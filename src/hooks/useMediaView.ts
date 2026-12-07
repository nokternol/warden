import { type MediaChoice, mediaUrlOver, readMediaUrl, scopeOf } from '@app/lib/mediaUrl';
import type { MediaRuleDescriptor, Sort } from '@contract/media';
import type { ContentType, Filter, FilterValue } from '@contract/schemas';
import { useMemo, useRef } from 'react';
import { type AddressParams, useAddressBar } from './useAddressBar';
import { useMediaRules } from './useMediaRules';

const NO_RULES: MediaRuleDescriptor[] = [];

/** A filter's new value, or how to get it from the value the address holds when it is written. */
export type FilterChange =
  | FilterValue
  | undefined
  | ((current: FilterValue | undefined) => FilterValue | undefined);

/** The filters of `filters` without `ruleKey`'s, plus `value` for it when given. */
function withFilter(filters: Filter[], ruleKey: string, value: FilterValue | undefined) {
  const rest = filters.filter((f) => f.ruleKey !== ruleKey);
  // An empty text value (a cleared title search) selects nothing, so it is not a filter.
  return value === undefined || value === '' ? rest : [...rest, { ruleKey, value }];
}

/**
 * The Media view: the page's tab, and filters and sort per content type, as the Media URL holds them.
 * It holds no copy: it reads the address bar and the served rules on every render, and every verb is
 * a change to the address bar. Results and Save read the address as shown; controls read the newest
 * address asked for, so a value still waiting for a typing pause shows in its box.
 */
export function useMediaView() {
  const address = useAddressBar();
  const { rules: served } = useMediaRules();
  const rules = served ?? NO_RULES;
  const choice = useMemo(() => readMediaUrl(address.shown, rules), [address.shown, rules]);
  const asked = useMemo(() => readMediaUrl(address.asked, rules), [address.asked, rules]);

  const latestRules = useRef(rules);
  latestRules.current = rules;
  const latestServed = useRef(served);
  latestServed.current = served;

  /** A rewrite of the address that applies `change` to the choice it holds when written. */
  const rewriting =
    (change: (base: MediaChoice) => Partial<MediaChoice>) => (params: AddressParams) => {
      const base = readMediaUrl(params, latestRules.current);
      return mediaUrlOver(params, { ...base, ...change(base) }, latestServed.current);
    };

  /** Sets a filter on every content type its rule covers. */
  const settingFilter = (rule: MediaRuleDescriptor, change: FilterChange) =>
    rewriting((base) => {
      const filters = { ...base.filters };
      const current = filters[rule.contentTypes[0] as ContentType].find(
        (f) => f.ruleKey === rule.key
      )?.value;
      const value = typeof change === 'function' ? change(current) : change;
      for (const contentType of rule.contentTypes) {
        filters[contentType] = withFilter(filters[contentType], rule.key, value);
      }
      return { filters };
    });

  /** Changes a filter on every content type its rule covers. */
  const changeFilter = (rule: MediaRuleDescriptor, value: FilterValue | undefined) =>
    address.change(settingFilter(rule, value), [typingKey(rule)]);

  /** Changes a filter once the owner pauses typing it. */
  const typeFilter = (rule: MediaRuleDescriptor, change: FilterChange) =>
    address.changeAfterPause(typingKey(rule), settingFilter(rule, change));

  const changeSort = (contentType: ContentType, sort: Sort) =>
    address.change(rewriting((base) => ({ sort: { ...base.sort, [contentType]: sort } })));

  /** Removes every filter applying to one content type: its own and those shared with the other.
   *  The other content type's own filters and every sort stay. */
  const clearFilters = (contentType: ContentType) => {
    const applying = rules.filter((r) => r.contentTypes.includes(contentType)).map(typingKey);
    address.change(
      rewriting((base) => {
        const other: ContentType = contentType === 'movie' ? 'series' : 'movie';
        const otherOwn = base.filters[other].filter(
          ({ ruleKey }) => !isShared(latestRules.current, ruleKey)
        );
        return { filters: { [contentType]: [], [other]: otherOwn } as MediaChoice['filters'] };
      }),
      applying
    );
  };

  return {
    tab: choice.tab,
    showTab: (tab: ContentType) => address.change(rewriting(() => ({ tab }))),
    filtersOf: (contentType: ContentType) => choice.filters[contentType],
    /** Each content type's filters as the newest address asked for holds them. */
    askedFiltersOf: (contentType: ContentType) => asked.filters[contentType],
    sortOf: (contentType: ContentType) => choice.sort[contentType],
    changeFilter,
    typeFilter,
    changeSort,
    clearFilters,
    /** Whether a change is still on its way to the URL, so what it shows is not yet current. */
    updating: address.changing,
    /** Whether the served rules have loaded, so the URL's filters can be read. */
    ready: served !== undefined,
  };
}

/** What a rule's typing is held under: its key alone is reused by rules of each content type. */
function typingKey(rule: MediaRuleDescriptor) {
  return `${scopeOf(rule)}:${rule.key}`;
}

/** Whether the key names a rule covering both content types. */
function isShared(rules: MediaRuleDescriptor[], ruleKey: string) {
  return rules.some((r) => r.key === ruleKey && r.contentTypes.length === 2);
}
