import { MintedIdSchema } from '@contract/schemas';
import type { z } from 'zod';

type MintedId = z.infer<typeof MintedIdSchema>;

// ─── Multi-value filter codec ─────────────────────────────────────────────────
//
// A multi-value rule's selection is held in filter state (and the URL and saved
// queries) as one comma-separated string. This is the only place that string is
// read or written; controls and query adapters work with arrays.

/** The minted ids in a comma-separated value of `<providerId>:<id>` pairs; a part that is not two
 *  positive integers joined by one colon is dropped. */
export function parseMintedIds(csv: string | undefined): MintedId[] {
  return parseStrings(csv).flatMap((part) => {
    const [providerId, id, ...rest] = part.split(':');
    const minted = MintedIdSchema.safeParse({ providerId: Number(providerId), id: Number(id) });
    return minted.success && rest.length === 0 ? [minted.data] : [];
  });
}

/** The trimmed, non-empty entries of a comma-separated value. */
export function parseStrings(csv: string | undefined): string[] {
  if (!csv) return [];
  return csv
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

/** A selection as a comma-separated value, or `undefined` when nothing is selected
 *  (an unset rule, not an empty string). */
export function toCsv(values: readonly (string | number)[]): string | undefined {
  return values.length > 0 ? values.join(',') : undefined;
}
