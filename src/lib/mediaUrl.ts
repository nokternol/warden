import { parseIds, toCsv } from '@app/lib/multiValueFilter';
import { type MediaRuleDescriptor, SORT_DEFAULT, type Sort, SortSchema } from '@contract/media';
import {
  type ContentType,
  DataTypes,
  type Filter,
  FilterSchema,
  type RangeValue,
} from '@contract/schemas';
import { z } from 'zod';

/**
 * The Media URL: the address bar of the Media page, the only holder of the owner's choice of tab,
 * filters and sort. This module is its one reader (`readMediaUrl`) and its writer: `mediaUrlFor`
 * builds an address for a choice, and `mediaUrlOver` writes a choice over an address, keeping its
 * filters until the rules have loaded. The router owns the data.
 *
 * A filter's parameter is its rule's key, prefixed with the content type (`movieTagIds`) only when
 * the key is used by rules of different content types among the offered rules; a range rule writes
 * `Min`/`Max`, an instance-scoped rule names its instance in a `ProviderId` sibling. The pinned names
 * live in `tests/fixtures/mediaUrlParameters.ts`.
 */

const QUALIFIER_SUFFIX = 'ProviderId';

// What a parameter's text must be for its rule to take it. A value that fails is not a filter.
const UrlNumber = z.string().trim().min(1).pipe(z.coerce.number<string>());
const UrlInstance = z.string().trim().min(1).pipe(z.coerce.number<string>().int().positive());
const URL_VALUE: Partial<Record<MediaRuleDescriptor['dataType'], z.ZodType<Filter['value']>>> = {
  number: UrlNumber,
  boolean: z.enum(['true', 'false']).transform((v) => v === 'true'),
  'instance-ids': z.string().refine((csv) => parseIds(csv).length > 0),
};
const CONTENT_TYPES: readonly ContentType[] = ['movie', 'series'];

export type ContentScope = 'shared' | ContentType;

/** The owner's choice as the Media URL holds it. */
export interface MediaChoice {
  tab: ContentType;
  filters: Record<ContentType, Filter[]>;
  sort: Record<ContentType, Sort>;
}

type Query = Record<string, string | string[] | undefined>;

export function scopeOf(rule: MediaRuleDescriptor): ContentScope {
  if (rule.contentTypes.length === 2) return 'shared';
  return rule.contentTypes[0] === 'movie' ? 'movie' : 'series';
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

interface ParamMeta {
  rule: MediaRuleDescriptor;
  bound?: 'min' | 'max';
}

/** The offered rules' parameter names, both ways. */
export interface FieldIndex {
  paramNameFor: (scope: ContentScope, key: string) => string;
  reverse: Map<string, ParamMeta>;
}

export function computeFieldIndex(rules: MediaRuleDescriptor[]): FieldIndex {
  const scopesByKey = new Map<string, Set<ContentScope>>();
  for (const r of rules) {
    if (!scopesByKey.has(r.key)) scopesByKey.set(r.key, new Set());
    scopesByKey.get(r.key)!.add(scopeOf(r));
  }

  const paramNames = new Map<string, string>(); // `${scope}:${key}` -> paramBase
  const reverse = new Map<string, ParamMeta>();

  for (const rule of rules) {
    const scope = scopeOf(rule);
    const collides = (scopesByKey.get(rule.key)?.size ?? 0) > 1;
    const paramBase = collides ? `${scope}${capitalize(rule.key)}` : rule.key;
    paramNames.set(`${scope}:${rule.key}`, paramBase);

    if (rule.dataType === 'range') {
      reverse.set(`${paramBase}Min`, { rule, bound: 'min' });
      reverse.set(`${paramBase}Max`, { rule, bound: 'max' });
    } else {
      reverse.set(paramBase, { rule });
    }
  }

  return {
    paramNameFor: (scope, key) => paramNames.get(`${scope}:${key}`) ?? key,
    reverse,
  };
}

/** The offered rule a filter of this content type is read by, if any. */
export function ruleFor(rules: MediaRuleDescriptor[], ruleKey: string, contentType: ContentType) {
  return rules.find((r) => r.key === ruleKey && r.contentTypes.includes(contentType));
}

/**
 * Reads the owner's choice from the Media URL. A parameter naming no offered rule, or holding a
 * value its rule cannot read, is dropped here, where it enters.
 */
export function readMediaUrl(query: Query, rules: MediaRuleDescriptor[]): MediaChoice {
  const index = computeFieldIndex(rules);
  const values = new Map<MediaRuleDescriptor, Filter['value']>();
  const ranges = new Map<MediaRuleDescriptor, RangeValue>();
  const qualifiers = new Map<MediaRuleDescriptor, number>();
  const sort: Record<ContentType, Sort> = { movie: SORT_DEFAULT, series: SORT_DEFAULT };

  for (const [param, raw] of Object.entries(query)) {
    if (typeof raw !== 'string') continue;
    if (param === 'movieSort' || param === 'seriesSort') {
      // An unknown sort shows titles in the default order.
      const known = SortSchema.safeParse(raw);
      if (known.success) sort[param === 'movieSort' ? 'movie' : 'series'] = known.data;
    } else if (param.endsWith(QUALIFIER_SUFFIX)) {
      const meta = index.reverse.get(param.slice(0, -QUALIFIER_SUFFIX.length));
      const instance = UrlInstance.safeParse(raw);
      if (meta && scopeOf(meta.rule) !== 'shared' && instance.success) {
        qualifiers.set(meta.rule, instance.data);
      }
    } else {
      const meta = index.reverse.get(param);
      if (!meta) continue;
      if (meta.bound) {
        const n = UrlNumber.safeParse(raw);
        if (n.success) {
          const range = { ...ranges.get(meta.rule), [meta.bound]: n.data };
          ranges.set(meta.rule, range);
          values.set(meta.rule, range);
        }
        continue;
      }
      const value = readValue(meta.rule, raw);
      if (value !== undefined) values.set(meta.rule, value);
    }
  }

  const filters: Record<ContentType, Filter[]> = { movie: [], series: [] };
  for (const [rule, value] of Array.from(values)) {
    // An empty text value (a cleared title search) selects nothing, so it is not a filter.
    if (value === '') continue;
    const raw = { ruleKey: rule.key, value: asContractValue(rule, value, qualifiers.get(rule)) };
    const parsed = FilterSchema.safeParse(raw);
    if (!parsed.success) continue;
    for (const contentType of rule.contentTypes) filters[contentType].push(parsed.data);
  }

  return { tab: query.tab === 'series' ? 'series' : 'movie', filters, sort };
}

function readValue(rule: MediaRuleDescriptor, raw: string): Filter['value'] | undefined {
  const read = URL_VALUE[rule.dataType]?.safeParse(raw) ?? { success: true, data: raw };
  return read.success ? read.data : undefined;
}

/** An instance-scoped rule's comma-separated ids become `{ ids }`, qualified by the instance the URL names. */
function asContractValue(
  rule: MediaRuleDescriptor,
  value: Filter['value'],
  providerId: number | undefined
): Filter['value'] {
  if (!rule.instanceScoped) return value;
  const ids = parseIds(String(value));
  return providerId === undefined ? { ids } : { providerId, ids };
}

/**
 * The Media URL showing a choice: the tab, each content type's filters and sort. A filter whose rule
 * is not offered for its content type has no parameter, so it is left out.
 */
export function mediaUrlFor(
  choice: {
    tab: ContentType;
    filters: Partial<Record<ContentType, Filter[]>>;
    sort?: Partial<Record<ContentType, Sort>>;
  },
  rules: MediaRuleDescriptor[]
): { pathname: string; query: Record<string, string> } {
  const index = computeFieldIndex(rules);
  const query: Record<string, string> = {};
  for (const contentType of CONTENT_TYPES) {
    const sort = choice.sort?.[contentType];
    if (sort !== undefined && sort !== SORT_DEFAULT) query[`${contentType}Sort`] = sort;
  }

  for (const contentType of CONTENT_TYPES) {
    for (const filter of choice.filters[contentType] ?? []) {
      const rule = ruleFor(rules, filter.ruleKey, contentType);
      if (rule)
        Object.assign(query, filterParams(index.paramNameFor(scopeOf(rule), rule.key), filter));
    }
  }

  if (choice.tab === 'series') query.tab = 'series';
  return { pathname: '/media', query };
}

/** The parameters that write a filter's value under `paramBase`; none when it selects nothing. */
function filterParams(paramBase: string, filter: Filter): Record<string, string> {
  switch (filter.dataType) {
    case DataTypes['instance-ids']: {
      const { ids: idList, providerId } = filter.value;
      const ids = toCsv(idList);
      if (ids === undefined) return {};
      if (providerId === undefined) return { [paramBase]: ids };
      return { [paramBase]: ids, [`${paramBase}${QUALIFIER_SUFFIX}`]: String(providerId) };
    }
    case DataTypes.range: {
      const params: Record<string, string> = {};
      if (filter.value.min !== undefined) params[`${paramBase}Min`] = String(filter.value.min);
      if (filter.value.max !== undefined) params[`${paramBase}Max`] = String(filter.value.max);
      return params;
    }
    default:
      return textParams(paramBase, filter.value);
  }
}

/** The parameter writing a text, number or boolean value; none for an empty text. */
function textParams(paramBase: string, value: string | number | boolean): Record<string, string> {
  // An empty text value (a cleared title search) selects nothing, so it is not a filter.
  return value === '' ? {} : { [paramBase]: String(value) };
}

/**
 * `params` with one rule's filter written as `value`, or removed when `value` is undefined. A change
 * from a control enters the Media URL here, as text; `readMediaUrl` makes the filter from it.
 */
export function withFilterParams(
  params: Query,
  rule: MediaRuleDescriptor,
  value: Filter['value'] | undefined,
  rules: MediaRuleDescriptor[]
): Query {
  const paramBase = computeFieldIndex(rules).paramNameFor(scopeOf(rule), rule.key);
  const own = new Set(
    ['', 'Min', 'Max', QUALIFIER_SUFFIX].map((suffix) => `${paramBase}${suffix}`)
  );
  const rest = Object.fromEntries(Object.entries(params).filter(([param]) => !own.has(param)));
  if (value === undefined) return rest;
  // A control hands on a value of any rule, so it is checked as this rule's filter before it is
  // written; a value the rule cannot take is not written.
  const filter = FilterSchema.safeParse({ ruleKey: rule.key, value });
  return filter.success ? { ...rest, ...filterParams(paramBase, filter.data) } : rest;
}

const CHOICE_PARAMETERS = new Set(['tab', 'movieSort', 'seriesSort']);

/**
 * The Media URL for `choice`, written over `params`. Until the rules have loaded no filter can be
 * read, so every parameter but the tab and sorts stays as written; once they have, the URL holds only
 * what the offered rules read.
 */
export function mediaUrlOver(
  params: Query,
  choice: Parameters<typeof mediaUrlFor>[0],
  rules: MediaRuleDescriptor[] | undefined
): Query {
  if (rules) return mediaUrlFor(choice, rules).query;
  const unread = Object.fromEntries(
    Object.entries(params).filter(([param]) => !CHOICE_PARAMETERS.has(param))
  );
  return { ...unread, ...mediaUrlFor(choice, []).query };
}

/**
 * Whether Media can show exactly this query: every filter has an offered rule for its content type,
 * the same test `readMediaUrl` keeps a parameter by. Otherwise Media would show a wider set.
 */
export function canOpenInMedia(
  query: { contentType: ContentType; filters: Filter[] },
  rules: MediaRuleDescriptor[]
): boolean {
  return query.filters.every(({ ruleKey }) => ruleFor(rules, ruleKey, query.contentType));
}
