import type { AddressParams } from '@app/lib/addressBar';
import { QueryIntSchema } from '@contract/schemas';
import { z } from 'zod';

/**
 * The Runs URL: the Runs page's address, the only holder of the chosen automation. This module is
 * its one reader and writer. The router owns the data.
 */

/** The Runs page's path. */
const RUNS_PAGE_PATH = '/runs';

/** The Runs URL's parameter names. */
const RUNS_URL_PARAMETERS = { chosenAutomation: 'automationId' } as const;

// A parameter's text and the automation id it holds, both ways. It reads with the contract's
// QueryIntSchema; text that schema refuses fails to decode.
const AutomationIdText = z.codec(z.string(), z.number(), {
  decode: (text, ctx) => {
    const read = QueryIntSchema.safeParse(text);
    if (read.success) return read.data;
    ctx.issues.push({ code: 'custom', message: 'not an automation id', input: text });
    return z.NEVER;
  },
  encode: String,
});

/**
 * The chosen automation, or undefined for every automation: when the parameter is absent,
 * repeated, or holds text that is not an automation id.
 */
export function readRunsUrl(address: AddressParams): number | undefined {
  const text = address[RUNS_URL_PARAMETERS.chosenAutomation];
  if (typeof text !== 'string') return undefined;
  const read = z.safeDecode(AutomationIdText, text);
  return read.success ? read.data : undefined;
}

/**
 * The address with the chosen automation written over it, keeping every other parameter.
 */
export function runsUrlOver(address: AddressParams, chosen: number | undefined): AddressParams {
  if (chosen === undefined) {
    const { [RUNS_URL_PARAMETERS.chosenAutomation]: _, ...rest } = address;
    return rest;
  }
  return {
    ...address,
    [RUNS_URL_PARAMETERS.chosenAutomation]: z.encode(AutomationIdText, chosen),
  };
}

/** One automation's Runs address: the text a plain link uses. */
export function runsUrlFor(automationId: number): string {
  const text = z.encode(AutomationIdText, automationId);
  return `${RUNS_PAGE_PATH}?${RUNS_URL_PARAMETERS.chosenAutomation}=${text}`;
}
