import {
  choiceText,
  mintedIdChoices,
  optionChoices,
  stringChoices,
  UNLISTED,
} from '@app/lib/choiceList';
import { ruleFor } from '@app/lib/mediaUrl';
import type { MediaRuleDescriptor } from '@contract/media';
import {
  type ContentType,
  DataTypes,
  type Filter,
  type MintedId,
  type RangeValue,
} from '@contract/schemas';

function formatRange({ min, max }: RangeValue): string {
  if (min !== undefined && max !== undefined) return `${min}–${max}`;
  return min !== undefined ? `${min} or more` : `up to ${max}`;
}

/** Each chosen minted id's label, with its instance's name when the rule's options name more than
 *  one instance; an id the options no longer list is named by its id and marked unlisted, beside its
 *  instance's name when its instance still lists others. Without its rule, what is listed is not
 *  known, so each id is named by itself, unmarked. */
function namesOf(rule: MediaRuleDescriptor | undefined, chosen: readonly MintedId[]): string {
  if (rule?.dataType !== 'instance-ids') return chosen.map(({ id }) => String(id)).join('; ');
  const instanceNames = new Map(
    rule.options.map((option) => [option.providerId, option.providerName])
  );
  const spansInstances = instanceNames.size > 1;
  return mintedIdChoices(rule.options, chosen)
    .filter((item) => item.chosen)
    .map((item) => {
      const instance = instanceNames.get(item.value.providerId);
      if (!spansInstances || instance === undefined) return choiceText(item);
      return item.kind === 'listed'
        ? `${item.label} (${instance})`
        : `${item.label} (${UNLISTED}, ${instance})`;
    })
    .join('; ');
}

function formatValue(rule: MediaRuleDescriptor | undefined, filter: Filter): string {
  if (filter.dataType === DataTypes['instance-ids']) return namesOf(rule, filter.value);
  if (filter.dataType === DataTypes.range) return formatRange(filter.value);
  const { value } = filter;
  if (typeof value === 'boolean') {
    const labels = rule?.dataType === 'boolean' ? rule.valueLabels : undefined;
    return labels ? labels[value ? 'true' : 'false'] : value ? 'Yes' : 'No';
  }
  if (
    (rule?.dataType === 'string' || rule?.dataType === 'number') &&
    rule.options &&
    (typeof value === 'string' || typeof value === 'number')
  ) {
    const chosen = optionChoices<string | number>(rule.options, value).find((item) => item.chosen);
    if (chosen) return choiceText(chosen);
  }
  if (filter.dataType === DataTypes['csv-strings']) {
    if (rule?.dataType !== 'csv-strings') return filter.value.join('; ');
    return stringChoices(rule.options, filter.value)
      .filter((item) => item.chosen)
      .map(choiceText)
      .join('; ');
  }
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
    .map((filter) => {
      const { ruleKey } = filter;
      const rule = ruleFor(rules, ruleKey, contentType);
      return `${rule?.label ?? labelFromKey(ruleKey)}: ${formatValue(rule, filter)}`;
    });
}
