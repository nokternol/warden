import { type ContentType, DataTypes, type Filter } from '@contract/schemas';
import type { MetadataProviderType } from '../../database/schema';
import { ValidationError } from '../../kernel/errors';
import type { LibraryCopy } from './libraryCache';
import { getRule, type MediaRule, suppliersOf } from './ruleRegistry';

/**
 * The conditions one evaluation answers: the filters of each included and each excluded query.
 * `contentType` picks the rule set, which an evaluation over no copies still needs.
 */
export interface Conditions<C extends ContentType = ContentType> {
  contentType: C;
  include: Filter[][];
  exclude: Filter[][];
}

/** One title the conditions select, among the copies they were evaluated over. */
export interface SelectedTitle<C extends ContentType = ContentType> {
  mediaIdentityId: number;
  /** Every copy of the title among the given copies, in the given order. */
  copies: LibraryCopy<C>[];
  /**
   * The copies that alone meet every filter of an included query the title meets; may be empty.
   * It only chooses which copy represents the title; it never decides selection or targets.
   */
  met: LibraryCopy<C>[];
}

/** Whether one copy, on its own, meets one filter. */
type CopyTest<C extends ContentType> = (copy: LibraryCopy<C>) => boolean;

/** The rule a filter names. A key naming no rule throws: treating it as met widens an include, and
 * treating it as unmet widens through an exclude. */
function ruleOf<C extends ContentType>(filter: Filter, contentType: C) {
  const rule = getRule(filter.ruleKey, contentType);
  if (!rule)
    throw new ValidationError(`This query uses a filter that no longer exists: ${filter.ruleKey}`);
  return rule;
}

/**
 * A filter as a test of one copy, its rule looked up once. A chosen tag or profile is a minted id,
 * a claim about its instance's id space, so a copy is tested only against the ids chosen in its own
 * instance.
 */
function testOf<C extends ContentType>(filter: Filter, contentType: C): CopyTest<C> {
  const rule = ruleOf(filter, contentType);
  return (copy) =>
    filter.dataType === DataTypes['instance-ids']
      ? rule.predicate(
          copy.item,
          filter.value
            .filter(({ providerId }) => providerId === copy.item._sourceIds.providerId)
            .map(({ id }) => id)
        )
      : rule.predicate(copy.item, filter.value);
}

/**
 * Whether a rule's fact is known for a title: a rule reading the catalog always is, and any other
 * is when a service that supplies it has answered about the title.
 */
function isKnown(
  rule: MediaRule,
  contentType: ContentType,
  answeredBy: ReadonlySet<MetadataProviderType>
): boolean {
  return (
    rule.reads === 'catalog' || suppliersOf(rule, contentType).some((type) => answeredBy.has(type))
  );
}

/** The given copies grouped by title, each title keyed where its first copy appears. */
function titlesOf<C extends ContentType>(copies: LibraryCopy<C>[]): Map<number, LibraryCopy<C>[]> {
  const titles = new Map<number, LibraryCopy<C>[]>();
  for (const copy of copies) {
    const group = titles.get(copy.mediaIdentityId);
    if (group) group.push(copy);
    else titles.set(copy.mediaIdentityId, [copy]);
  }
  return titles;
}

/**
 * The one evaluation of the catalog: which titles a set of conditions selects among the copies
 * it is given. The Media page, query counts and automation planning all read its answer, so no
 * other part of Warden decides whether a title meets conditions.
 */
export class MediaQueryEngine {
  /**
   * The titles `conditions` select among `copies`, in the order each title's first copy appears.
   * Owns no data and reads nothing else. Every rule is looked up before any copy is read.
   */
  select<C extends ContentType>(
    copies: LibraryCopy<C>[],
    conditions: Conditions<C>
  ): SelectedTitle<C>[] {
    const { contentType } = conditions;
    const resolve = (filters: Filter[]) => filters.map((f) => testOf(f, contentType));
    const include = conditions.include.map(resolve);
    const exclude = conditions.exclude.map(resolve);
    const rules = [...conditions.include, ...conditions.exclude]
      .flat()
      .map((f) => ruleOf(f, contentType));
    return [...titlesOf(copies)].flatMap(([mediaIdentityId, group]) => {
      const answeredBy = new Set(group.flatMap((copy) => [...copy.answeredBy]));
      if (!rules.every((rule) => isKnown(rule, contentType, answeredBy))) return [];
      const titleMeets = (query: CopyTest<C>[]) =>
        query.every((test) => group.some((copy) => test(copy)));
      const metQueries = include.filter(titleMeets);
      if (metQueries.length === 0 || exclude.some(titleMeets)) return [];
      const met = group.filter((copy) => metQueries.some((query) => query.every((t) => t(copy))));
      return [{ mediaIdentityId, copies: group, met }];
    });
  }
}
