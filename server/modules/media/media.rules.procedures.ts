import { isOfferedRule } from '@contract/scope';
import { api } from '@server/kernel/api';
import type { KernelCradle } from '@server/kernel/container';
import type { MediaCradle } from './media.registrations';
import { MEDIA_RULES, describeRule } from './ruleRegistry';
import type { MediaRule, MediaRuleDescriptor } from './ruleRegistry';

const RULES: readonly MediaRule[] = Object.values(MEDIA_RULES).flat();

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
