import { QueryIntSchema } from '@contract/schemas';
import { z } from 'zod';
import type { AddressParams } from './addressBar';

const AUTOMATION_ID = 'automationId';

/** A two-way codec between query-string text and an automation id, reading with QueryIntSchema. */
const AutomationIdCodec = z.codec(z.string(), z.number(), {
  decode: (text) => {
    const parsed = QueryIntSchema.safeParse(text);
    if (!parsed.success) {
      throw new Error('invalid automation id');
    }
    return parsed.data;
  },
  encode: String,
});

/** Reads the chosen automation from the address, or undefined for every automation. */
export function readRunsUrl(address: AddressParams): number | undefined {
  const raw = address[AUTOMATION_ID];
  if (typeof raw !== 'string') {
    return undefined;
  }
  const decoded = z.safeDecode(AutomationIdCodec, raw);
  return decoded.success ? decoded.data : undefined;
}
