import { type MediaChoice, mediaUrlFor, readMediaUrl } from '@app/lib/mediaUrl';
import type { MediaRuleDescriptor } from '@contract/media';
import type { ContentType, Filter, FilterValue } from '@contract/schemas';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useState } from 'react';
import { useMediaRules } from './useMediaRules';

const TITLE_DELAY_MS = 300;
const NO_RULES: MediaRuleDescriptor[] = [];

/** The filters of `filters` without `ruleKey`'s, plus `value` for it when given. */
function withFilter(filters: Filter[], ruleKey: string, value: FilterValue | undefined) {
  const rest = filters.filter((f) => f.ruleKey !== ruleKey);
  // An empty text value (a cleared title search) selects nothing, so it is not a filter.
  return value === undefined || value === '' ? rest : [...rest, { ruleKey, value }];
}

/**
 * The Media view: the page's tab, and filters and sort per content type, as the Media URL holds them.
 * It holds no copy: it reads the router and the served rules on every render, and every verb writes
 * the URL.
 */
export function useMediaView() {
  const router = useRouter();
  const { rules: served } = useMediaRules();
  const rules = served ?? NO_RULES;
  const choice = useMemo(() => readMediaUrl(router.query, rules), [router.query, rules]);

  const show = (next: Partial<MediaChoice>) =>
    void router.replace(mediaUrlFor({ ...choice, ...next }, rules), undefined, { shallow: true });

  /** Changes a filter on every content type its rule covers. */
  const changeFilter = (rule: MediaRuleDescriptor, value: FilterValue | undefined) => {
    const filters = { ...choice.filters };
    for (const contentType of rule.contentTypes) {
      filters[contentType] = withFilter(filters[contentType], rule.key, value);
    }
    show({ filters });
  };

  const changeSort = (contentType: ContentType, sort: string) =>
    show({ sort: { ...choice.sort, [contentType]: sort } });

  /** Removes every filter applying to one content type: its own and those shared with the other.
   *  The other content type's own filters and every sort stay. */
  const clearFilters = (contentType: ContentType) => {
    const other: ContentType = contentType === 'movie' ? 'series' : 'movie';
    const otherOwn = choice.filters[other].filter(({ ruleKey }) => !isShared(rules, ruleKey));
    show({ filters: { [contentType]: [], [other]: otherOwn } as MediaChoice['filters'] });
  };

  const title = choice.filters.movie.find((f) => f.ruleKey === 'title')?.value;
  const [delayedTitle, setDelayedTitle] = useState(title);
  useEffect(() => {
    const timer = setTimeout(() => setDelayedTitle(title), TITLE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [title]);

  /** A content type's filters with the title as it stood once typing paused: what is browsed and saved. */
  const delayedFiltersOf = (contentType: ContentType) =>
    withFilter(choice.filters[contentType], 'title', delayedTitle);

  return {
    tab: choice.tab,
    showTab: (tab: ContentType) => show({ tab }),
    filtersOf: (contentType: ContentType) => choice.filters[contentType],
    delayedFiltersOf,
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
