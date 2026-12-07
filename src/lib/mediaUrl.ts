import { parseIds, toCsv } from '@app/lib/multiValueFilter';
import { type MediaRuleDescriptor, SORT_DEFAULT, type Sort, SortSchema } from '@contract/media';
import {
  type ContentType,
  type Filter,
  type FilterValue,
  type RangeValue,
  isInstanceScopedValue,
} from '@contract/schemas';
import { z } from 'zod';

/**
 * The Media URL: the address bar of the Media page, the only holder of the owner's choice of tab,
 * filters and sort. This module is its one reader (`readMediaUrl`) and its writer: `mediaUrlFor`
 * builds an address for a choice, and `mediaUrlOver` writes a choice over an address, keeping the
 * parameters the offered rules do not read. The router owns the data.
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
const URL_VALUE: Partial<Record<MediaRuleDescriptor['dataType'], z.ZodType<FilterValue>>> = {
  number: UrlNumber,
  boolean: z.enum(['true', 'false']),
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
function ruleFor(rules: MediaRuleDescriptor[], ruleKey: string, contentType: ContentType) {
  return rules.find((r) => r.key === ruleKey && r.contentTypes.includes(contentType));
}

/**
 * Reads the owner's choice from the Media URL. A parameter naming no offered rule, or holding a
 * value its rule cannot read, is dropped here, where it enters.
 */
export function readMediaUrl(query: Query, rules: MediaRuleDescriptor[]): MediaChoice {
  const index = computeFieldIndex(rules);
  const values = new Map<MediaRuleDescriptor, FilterValue>();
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
      const value = readValue(meta, raw, values.get(meta.rule));
      if (value !== undefined) values.set(meta.rule, value);
    }
  }

  const filters: Record<ContentType, Filter[]> = { movie: [], series: [] };
  for (const [rule, value] of Array.from(values)) {
    // An empty text value (a cleared title search) selects nothing, so it is not a filter.
    if (value === '') continue;
    const filter = { ruleKey: rule.key, value: asContractValue(rule, value, qualifiers.get(rule)) };
    for (const contentType of rule.contentTypes) filters[contentType].push(filter);
  }

  return { tab: query.tab === 'series' ? 'series' : 'movie', filters, sort };
}

function readValue(
  { rule, bound }: ParamMeta,
  raw: string,
  existing: FilterValue | undefined
): FilterValue | undefined {
  if (bound) {
    const n = UrlNumber.safeParse(raw);
    return n.success ? { ...(existing as RangeValue | undefined), [bound]: n.data } : existing;
  }
  const read = URL_VALUE[rule.dataType]?.safeParse(raw) ?? { success: true, data: raw };
  return read.success ? read.data : undefined;
}

/** An instance-scoped rule's comma-separated ids become `{ ids }`, qualified by the instance the URL names. */
function asContractValue(
  rule: MediaRuleDescriptor,
  value: FilterValue,
  providerId: number | undefined
): FilterValue {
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
    for (const { ruleKey, value } of choice.filters[contentType] ?? []) {
      const rule = ruleFor(rules, ruleKey, contentType);
      if (!rule || value === '') continue;
      const paramBase = index.paramNameFor(scopeOf(rule), rule.key);
      if (typeof value !== 'object') {
        query[paramBase] = String(value);
      } else if (isInstanceScopedValue(value)) {
        const ids = toCsv(value.ids);
        if (ids === undefined) continue;
        query[paramBase] = ids;
        if (value.providerId !== undefined) {
          query[`${paramBase}${QUALIFIER_SUFFIX}`] = String(value.providerId);
        }
      } else {
        if (value.min !== undefined) query[`${paramBase}Min`] = String(value.min);
        if (value.max !== undefined) query[`${paramBase}Max`] = String(value.max);
      }
    }
  }

  if (choice.tab === 'series') query.tab = 'series';
  return { pathname: '/media', query };
}

/** Whether the parameter is one the Media URL reads with these rules: the tab, a sort, or a filter's. */
function isMediaParameter(param: string, index: FieldIndex): boolean {
  if (param === 'tab' || param === 'movieSort' || param === 'seriesSort') return true;
  const base = param.endsWith(QUALIFIER_SUFFIX) ? param.slice(0, -QUALIFIER_SUFFIX.length) : param;
  return index.reverse.has(base);
}

/**
 * The Media URL for `choice`, written over `params`: every parameter the offered rules do not read
 * stays as written, so a change made before the rules load, or while a rule is not offered, keeps it.
 */
export function mediaUrlOver(
  params: Query,
  choice: Parameters<typeof mediaUrlFor>[0],
  rules: MediaRuleDescriptor[]
): Query {
  const index = computeFieldIndex(rules);
  const unread = Object.fromEntries(
    Object.entries(params).filter(([param]) => !isMediaParameter(param, index))
  );
  return { ...unread, ...mediaUrlFor(choice, rules).query };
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
