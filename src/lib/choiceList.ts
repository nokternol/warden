// ─── How chosen values meet a rule's options ──────────────────────────────────
//
// Owns no data: the rule's options come from its descriptor, the chosen values from the filter.

import type { MintedId } from '@contract/schemas';

/** A minted id's key among a control's items: `<providerId>:<id>`, since two instances can mint one id. */
export function optionKey({ providerId, id }: MintedId): string {
  return `${providerId}:${id}`;
}

/** The keys of the chosen minted ids. */
export function selectedKeys(chosen: readonly MintedId[]): string[] {
  return chosen.map(optionKey);
}

/** The filter value a control's ticks make: the ticked items' minted ids, or `undefined` when none
 *  is ticked. */
export function chosenValue(
  items: readonly MintedId[],
  ticked: readonly string[]
): MintedId[] | undefined {
  const value = items
    .filter((item) => ticked.includes(optionKey(item)))
    .map(({ providerId, id }) => ({ providerId, id }));
  return value.length > 0 ? value : undefined;
}
