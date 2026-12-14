// ─── How chosen values meet a rule's options ──────────────────────────────────
//
// The one place a chosen value is matched to a rule's options. Owns no data: the options come from
// the rule's descriptor, the chosen values from the filter.

import type { MediaRuleDescriptor } from '@contract/media';
import { type MintedId, mintedIdText } from '@contract/schemas';

type InstanceIdsRule = Extract<MediaRuleDescriptor, { dataType: 'instance-ids' }>;

/** The word that marks a chosen value its rule's options do not list, wherever it shows. */
export const UNLISTED = 'unlisted';

/** One item a control lists for the owner's choice of a value: one of the rule's options, or a
 *  chosen value they do not list. */
export type ChoiceItem<V> = ListedChoice<V> | UnlistedChoice<V>;

interface ChoiceBase<V> {
  /** The item's key in its control. */
  key: string;
  label: string;
  value: V;
}

/** One of the rule's options, chosen or not. */
interface ListedChoice<V> extends ChoiceBase<V> {
  kind: 'listed';
  chosen: boolean;
  /** The minting instance's name, for a minted-id option. */
  providerName?: string;
}

/** A chosen value the rule's options do not list: always chosen, and named by itself. */
interface UnlistedChoice<V> extends ChoiceBase<V> {
  kind: 'unlisted';
  chosen: true;
}

/** How a chosen value reads wherever it is named: its label, marked when its rule does not list it. */
export function choiceText(item: ChoiceItem<unknown>): string {
  return item.kind === 'unlisted' ? `${item.label} (${UNLISTED})` : item.label;
}

interface ListedOption<V> {
  value: V;
  label: string;
  providerName?: string;
}

/** A control's items: its options, then each chosen value they do not list, matched by key. */
function choiceList<V>(
  options: readonly ListedOption<V>[],
  chosen: readonly V[],
  keyOf: (value: V) => string,
  labelOf: (value: V) => string
): ChoiceItem<V>[] {
  const chosenKeys = new Set(chosen.map(keyOf));
  const listed = options.map(
    ({ value, label, providerName }): ChoiceItem<V> => ({
      kind: 'listed',
      key: keyOf(value),
      label,
      value,
      chosen: chosenKeys.has(keyOf(value)),
      providerName,
    })
  );
  const listedKeys = new Set(listed.map((item) => item.key));
  const unlisted = chosen
    .filter((value) => !listedKeys.has(keyOf(value)))
    .map(
      (value): ChoiceItem<V> => ({
        kind: 'unlisted',
        key: keyOf(value),
        label: labelOf(value),
        value,
        chosen: true,
      })
    );
  return [...listed, ...unlisted];
}

/** The items a tags or profiles control lists: the rule's options, then each chosen minted id they
 *  do not list, labelled by its id. */
export function mintedIdChoices(
  listed: InstanceIdsRule['options'],
  chosen: readonly MintedId[]
): ChoiceItem<MintedId>[] {
  const options = listed.map((option) => ({
    value: { providerId: option.providerId, id: option.value },
    label: option.label,
    providerName: option.providerName,
  }));
  // Keyed by its text, since two instances can mint one id.
  return choiceList(options, chosen, mintedIdText, ({ id }) => String(id));
}

/** The items a control of text values lists: the options, then each chosen value they do not list,
 *  labelled by itself. */
export function stringChoices(
  options: readonly ListedOption<string>[],
  chosen: readonly string[]
): ChoiceItem<string>[] {
  return choiceList(options, chosen, String, String);
}

/** The items a one-value control lists: the options, then the chosen value when they do not list
 *  it, labelled by itself. */
export function optionChoices<V extends string | number>(
  options: readonly ListedOption<V>[],
  chosen: V | undefined
): ChoiceItem<V>[] {
  return choiceList(options, chosen === undefined ? [] : [chosen], String, String);
}

/** The values a control's ticks choose, in the order the control lists them; `undefined` when none
 *  is ticked. */
export function chosenValue<V>(
  items: readonly ChoiceItem<V>[],
  ticked: readonly string[]
): V[] | undefined {
  const value = items.filter((item) => ticked.includes(item.key)).map((item) => item.value);
  return value.length > 0 ? value : undefined;
}
