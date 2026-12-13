import { isOfferedRule } from '@contract/scope';
import { api } from '@server/kernel/api';
import type { KernelCradle } from '@server/kernel/container';
import type { MediaCradle } from './media.registrations';
import { MEDIA_RULES, describeRule } from './ruleRegistry';
import type { MediaRule, MediaRuleDescriptor } from './ruleRegistry';

// Widened for iteration: MEDIA_RULES's literal-narrowed export type (needed for the
// derived range-param-name types in ruleRegistry.ts) breaks `.includes()`'s overload
// resolution when iterated directly — a union of differently-typed readonly tuples has
// no single well-typed `includes` signature. The general `MediaRule` shape is all this
// handler needs.
const RULES: readonly MediaRule[] = MEDIA_RULES;

export function createRulesProcedures(
  cradle: Pick<MediaCradle, 'libraryCache'> & Pick<KernelCradle, 'scope'>
) {
  const { libraryCache, scope } = cradle;

  /** Every offered rule as described from one read of the library copy. */
  async function servedDescriptors(): Promise<MediaRuleDescriptor[]> {
    const library = await libraryCache.read();
    return RULES.filter((rule) => isOfferedRule(scope, rule.key)).flatMap(
      (rule) => describeRule(rule, library, scope) ?? []
    );
  }

  return {
    rules: api.media.rules.handler(async () => servedDescriptors()),
  };
}
