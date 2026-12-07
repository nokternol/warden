import { type MediaChoice, mediaUrlFor, readMediaUrl } from '@app/lib/mediaUrl';
import type { MediaRuleDescriptor, Sort } from '@contract/media';
import type { ContentType, Filter, FilterValue } from '@contract/schemas';
import { useRouter } from 'next/router';
import { useMemo, useRef } from 'react';
import { useMediaRules } from './useMediaRules';

const NO_RULES: MediaRuleDescriptor[] = [];

type Query = Record<string, string | string[] | undefined>;

/** Whether two URL queries name the same parameters and values. */
function sameQuery(a: Query, b: Query): boolean {
  const entries = (q: Query) =>
    JSON.stringify(Object.entries(q).sort(([x], [y]) => (x < y ? -1 : 1)));
  return entries(a) === entries(b);
}

/** The filters of `filters` without `ruleKey`'s, plus `value` for it when given. */
function withFilter(filters: Filter[], ruleKey: string, value: FilterValue | undefined) {
  const rest = filters.filter((f) => f.ruleKey !== ruleKey);
  // An empty text value (a cleared title search) selects nothing, so it is not a filter.
  return value === undefined || value === '' ? rest : [...rest, { ruleKey, value }];
}

/**
 * The Media view: the page's tab, and filters and sort per content type, as the Media URL holds them.
 * It holds no copy: it reads the router and the served rules on every render, and every verb writes
 * the URL. Each write is built on the newest URL asked for: the view keeps the one write it has asked
 * for and not yet seen land, and drops it once the router reports it, so a change made before an
 * earlier write lands keeps that write.
 */
export function useMediaView() {
  const router = useRouter();
  const { rules: served } = useMediaRules();
  const rules = served ?? NO_RULES;
  const choice = useMemo(() => readMediaUrl(router.query, rules), [router.query, rules]);

  const pending = useRef<Query | null>(null);
  const latest = useRef({ router, rules });
  latest.current = { router, rules };

  /** The choice as the newest URL asked for holds it. */
  const newest = (): MediaChoice => {
    const { router: current, rules: offered } = latest.current;
    if (pending.current && sameQuery(current.query, pending.current)) pending.current = null;
    return readMediaUrl(pending.current ?? current.query, offered);
  };

  const show = (change: (base: MediaChoice) => Partial<MediaChoice>) => {
    const base = newest();
    const url = mediaUrlFor({ ...base, ...change(base) }, latest.current.rules);
    pending.current = url.query;
    void latest.current.router.replace(url, undefined, { shallow: true });
  };

  /** Changes a filter on every content type its rule covers. */
  const changeFilter = (rule: MediaRuleDescriptor, value: FilterValue | undefined) =>
    show((base) => {
      const filters = { ...base.filters };
      for (const contentType of rule.contentTypes) {
        filters[contentType] = withFilter(filters[contentType], rule.key, value);
      }
      return { filters };
    });

  const changeSort = (contentType: ContentType, sort: Sort) =>
    show((base) => ({ sort: { ...base.sort, [contentType]: sort } }));

  /** Removes every filter applying to one content type: its own and those shared with the other.
   *  The other content type's own filters and every sort stay. */
  const clearFilters = (contentType: ContentType) =>
    show((base) => {
      const other: ContentType = contentType === 'movie' ? 'series' : 'movie';
      const otherOwn = base.filters[other].filter(
        ({ ruleKey }) => !isShared(latest.current.rules, ruleKey)
      );
      return { filters: { [contentType]: [], [other]: otherOwn } as MediaChoice['filters'] };
    });

  return {
    tab: choice.tab,
    showTab: (tab: ContentType) => show(() => ({ tab })),
    filtersOf: (contentType: ContentType) => choice.filters[contentType],
    sortOf: (contentType: ContentType) => choice.sort[contentType],
    changeFilter,
    changeSort,
    clearFilters,
    /** Whether the served rules have loaded, so the URL's filters can be read. */
    ready: served !== undefined,
  };
}

/** Whether the key names a rule covering both content types. */
function isShared(rules: MediaRuleDescriptor[], ruleKey: string) {
  return rules.some((r) => r.key === ruleKey && r.contentTypes.length === 2);
}
