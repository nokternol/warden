import { ruleFor } from '@app/lib/mediaUrl';
import type { MediaRuleDescriptor } from '@contract/media';
import {
  type ContentType,
  type Filter,
  type RangeValue,
  isInstanceScopedValue,
  isRangeValue,
} from '@contract/schemas';

function formatRange({ min, max }: RangeValue): string {
  if (min !== undefined && max !== undefined) return `${min}–${max}`;
  return min !== undefined ? `${min} or more` : `up to ${max}`;
}

/** The ids' labels from the rule's options, each from the instance the value names; a count when
 *  any id has no option. */
function namesOf(
  rule: MediaRuleDescriptor | undefined,
  { ids, providerId }: { ids: number[]; providerId?: number }
): string {
  const options = rule?.dataType === 'instance-ids' ? (rule.options ?? []) : [];
  const names = ids.map(
    (id) =>
      options.find(
        (o) => o.value === id && (providerId === undefined || o.providerId === providerId)
      )?.label
  );
  return names.every(Boolean) ? names.join(', ') : `${ids.length} selected`;
}

function formatValue(rule: MediaRuleDescriptor | undefined, value: Filter['value']): string {
  if (typeof value === 'boolean') {
    const labels = rule?.dataType === 'boolean' ? rule.valueLabels : undefined;
    return labels ? labels[value ? 'true' : 'false'] : value ? 'Yes' : 'No';
  }
  if (typeof value === 'object') {
    if (isInstanceScopedValue(value)) return namesOf(rule, value);
    if (isRangeValue(value)) return formatRange(value);
  }
  if ((rule?.dataType === 'string' || rule?.dataType === 'number') && rule.options) {
    const options: readonly { value: string | number; label: string }[] = rule.options;
    const option = options.find((o) => o.value === value);
    if (option) return option.label;
  }
  if (rule?.dataType === 'csv-strings') return String(value).split(',').join(', ');
  return String(value);
}

/** Words for a rule no active provider currently describes, so no chip shows a raw key. */
function labelFromKey(key: string): string {
  const words = key.replace(/([A-Z])/g, ' $1').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** One readable chip per filter of a `contentType` query, worded from the rules served for it. */
export function summarizeFilters(
  filters: Filter[],
  rules: MediaRuleDescriptor[],
  contentType: ContentType
): string[] {
  // A filter saved with an empty text value selects nothing, so it gets no chip.
  return filters
    .filter(({ value }) => value !== '')
    .map(({ ruleKey, value }) => {
      const rule = ruleFor(rules, ruleKey, contentType);
      return `${rule?.label ?? labelFromKey(ruleKey)}: ${formatValue(rule, value)}`;
    });
}
