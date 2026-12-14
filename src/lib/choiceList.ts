// ─── How chosen values meet a rule's options ──────────────────────────────────
//
// Owns no data: the rule's options come from its descriptor, the chosen values from the filter.

import type { MediaRuleDescriptor } from '@contract/media';
import type { MintedId } from '@contract/schemas';

type InstanceIdsRule = Extract<MediaRuleDescriptor, { dataType: 'instance-ids' }>;

/** A minted id's key among a control's items: `<providerId>:<id>`, since two instances can mint one id. */
export function optionKey({ providerId, id }: MintedId): string {
  return `${providerId}:${id}`;
}

/** One item a control lists for the owner's choice. */
export interface ChoiceItem {
  /** The item's key in its control. */
  key: string;
  label: string;
  minted: MintedId;
  chosen: boolean;
  /** A chosen value the rule's options do not list. */
  unlisted?: true;
  /** The minting instance's name, from a listed option; an unlisted item has none of its own. */
  providerName?: string;
}

/** The items a rule's control lists for the owner's choice: its options, then each chosen value its
 *  options do not list. */
export function choiceList(rule: InstanceIdsRule, chosen: readonly MintedId[]): ChoiceItem[] {
  const keys = new Set(chosen.map(optionKey));
  const listed = rule.options.map((option): ChoiceItem => {
    const minted = { providerId: option.providerId, id: option.value };
    const key = optionKey(minted);
    return {
      key,
      label: option.label,
      minted,
      chosen: keys.has(key),
      providerName: option.providerName,
    };
  });
  const listedKeys = new Set(listed.map((item) => item.key));
  const unlisted = chosen
    .filter((minted) => !listedKeys.has(optionKey(minted)))
    .map(
      (minted): ChoiceItem => ({
        key: optionKey(minted),
        label: String(minted.id),
        minted,
        chosen: true,
        unlisted: true,
      })
    );
  return [...listed, ...unlisted];
}

/** The filter value a control's ticks make: the ticked items' minted ids, or `undefined` when none
 *  is ticked. */
export function chosenValue(
  items: readonly ChoiceItem[],
  ticked: readonly string[]
): MintedId[] | undefined {
  const value = items.filter((item) => ticked.includes(item.key)).map((item) => item.minted);
  return value.length > 0 ? value : undefined;
}
