import type { FilterChange } from '@app/hooks/useMediaView';
import type { MediaRuleDescriptor } from '@contract/media';
import { type ContentType, type Filter, FilterSchema } from '@contract/schemas';
import { useState } from 'react';

const NO_FILTERS: Record<ContentType, Filter[]> = { movie: [], series: [] };

/**
 * Each content type's filters held in memory, for stories that show the filter bar without a router.
 * It changes a filter the way the Media view does: on every content type its rule covers.
 */
export function useStoryFilters(initial: Record<ContentType, Filter[]> = NO_FILTERS) {
  const [filters, setFilters] = useState(initial);
  const onFilterChange = (rule: MediaRuleDescriptor, change: FilterChange) =>
    setFilters((current) => {
      const next = { ...current };
      const held = current[rule.contentTypes[0] as ContentType].find(
        (f) => f.ruleKey === rule.key
      )?.value;
      const value = typeof change === 'function' ? change(held) : change;
      for (const contentType of rule.contentTypes) {
        const rest = current[contentType].filter((f) => f.ruleKey !== rule.key);
        next[contentType] =
          value === undefined || value === ''
            ? rest
            : [...rest, FilterSchema.parse({ ruleKey: rule.key, value })];
      }
      return next;
    });
  const isActive = filters.movie.length > 0 || filters.series.length > 0;
  return { filters, onFilterChange, clear: () => setFilters(NO_FILTERS), isActive };
}

/** Each content type's filters: `shared` entries apply to both, `movie` and `series` to their own. */
export function storyFilters(entries: {
  shared?: Filter[];
  movie?: Filter[];
  series?: Filter[];
}): Record<ContentType, Filter[]> {
  const shared = entries.shared ?? [];
  return {
    movie: [...shared, ...(entries.movie ?? [])],
    series: [...shared, ...(entries.series ?? [])],
  };
}
