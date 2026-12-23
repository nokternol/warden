import { type ContentType, DataTypes, type Filter, type RuleKey } from '@contract/schemas';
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

/**
 * One title the conditions would select or exclude, but cannot judge: a fact they use is unknown
 * for it, and nothing known about it rules it out. Titles are left out, not selected.
 */
export interface LeftOutTitle<C extends ContentType = ContentType> {
  mediaIdentityId: number;
  copies: LibraryCopy<C>[];
  /** The rules whose fact is unknown for the title, in the order the conditions use them, each once. */
  unknown: RuleKey[];
}

/** Whether one copy, on its own, meets one filter. */
type CopyTest<C extends ContentType> = (copy: LibraryCopy<C>) => boolean;

/** A filter resolved for one evaluation: its key, its rule and its test of one copy. */
interface ResolvedFilter<C extends ContentType> {
  key: RuleKey;
  rule: MediaRule;
  test: CopyTest<C>;
}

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
function resolve<C extends ContentType>(filter: Filter, contentType: C): ResolvedFilter<C> {
  const rule = ruleOf(filter, contentType);
  const test: CopyTest<C> = (copy) =>
    filter.dataType === DataTypes['instance-ids']
      ? rule.predicate(
          copy.item,
          filter.value
            .filter(({ providerId }) => providerId === copy.item._sourceIds.providerId)
            .map(({ id }) => id)
        )
      : rule.predicate(copy.item, filter.value);
  return { key: filter.ruleKey, rule, test };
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
 * it is given, and which it leaves out for an unknown fact. The Media page, query counts and
 * automation planning all read its answer, so no other part of Warden decides whether a title
 * meets conditions.
 */
export class MediaQueryEngine {
  /**
   * The titles `conditions` select among `copies`, in the order each title's first copy appears.
   * A title is selected only when every fact the conditions use is known for it. Owns no data and
   * reads nothing else. Every rule is looked up before any copy is read.
   */
  select<C extends ContentType>(
    copies: LibraryCopy<C>[],
    conditions: Conditions<C>
  ): SelectedTitle<C>[] {
    const { include, exclude, all } = this.resolveAll(conditions);
    return [...titlesOf(copies)].flatMap(([mediaIdentityId, group]) => {
      const answeredBy = answeredByOf(group);
      if (all.some((f) => !isKnown(f.rule, conditions.contentType, answeredBy))) return [];
      const titleMeets = (query: ResolvedFilter<C>[]) =>
        query.every((f) => group.some((copy) => f.test(copy)));
      const metQueries = include.filter(titleMeets);
      if (metQueries.length === 0 || exclude.some(titleMeets)) return [];
      const met = group.filter((copy) =>
        metQueries.some((query) => query.every((f) => f.test(copy)))
      );
      return [{ mediaIdentityId, copies: group, met }];
    });
  }

  /**
   * The titles `conditions` leave out among `copies`: each has an unknown fact, and an included
   * query could still be met once it is known, while no excluded query is met with every fact it
   * uses known. In the order each title's first copy appears.
   */
  leftOut<C extends ContentType>(
    copies: LibraryCopy<C>[],
    conditions: Conditions<C>
  ): LeftOutTitle<C>[] {
    const { include, exclude, all } = this.resolveAll(conditions);
    return [...titlesOf(copies)].flatMap(([mediaIdentityId, group]) => {
      const answeredBy = answeredByOf(group);
      const known = (f: ResolvedFilter<C>) => isKnown(f.rule, conditions.contentType, answeredBy);
      const unknown = [...new Set(all.filter((f) => !known(f)).map((f) => f.key))];
      if (unknown.length === 0) return [];
      const metHere = (f: ResolvedFilter<C>) => group.some((copy) => f.test(copy));
      const includeCouldMeet = include.some((query) => query.every((f) => !known(f) || metHere(f)));
      const excludedAnyway = exclude.some((query) => query.every((f) => known(f) && metHere(f)));
      if (!includeCouldMeet || excludedAnyway) return [];
      return [{ mediaIdentityId, copies: group, unknown }];
    });
  }

  /** Every filter of the conditions resolved, in the order the conditions use them. */
  private resolveAll<C extends ContentType>(conditions: Conditions<C>) {
    const { contentType } = conditions;
    const include = conditions.include.map((q) => q.map((f) => resolve(f, contentType)));
    const exclude = conditions.exclude.map((q) => q.map((f) => resolve(f, contentType)));
    return { include, exclude, all: [...include, ...exclude].flat() };
  }
}

/** The services that have answered about a title, across its copies. */
function answeredByOf<C extends ContentType>(
  group: LibraryCopy<C>[]
): ReadonlySet<MetadataProviderType> {
  return new Set(group.flatMap((copy) => [...copy.answeredBy]));
}
