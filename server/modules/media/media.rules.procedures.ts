import { isOfferedRule } from '@contract/scope';
import { api } from '@server/kernel/api';
import type { KernelCradle } from '@server/kernel/container';
import type { MediaCradle } from './media.registrations';
import type { AnyRuleEntry, MediaRuleDescriptor } from './ruleRegistry';
import { describeRule, MEDIA_RULES } from './ruleRegistry';

const ENTRIES: readonly AnyRuleEntry[] = Object.values(MEDIA_RULES);

export function createRulesProcedures(
  cradle: Pick<MediaCradle, 'libraryCache'> & Pick<KernelCradle, 'scope'>
) {
  const { libraryCache, scope } = cradle;

  /** Every offered rule as described from one read of the library copy. */
  async function servedDescriptors(): Promise<MediaRuleDescriptor[]> {
    const library = await libraryCache.read();
    return ENTRIES.flatMap((entry) => describeRule(entry, library, scope)).filter((descriptor) =>
      isOfferedRule(scope, descriptor.key)
    );
  }

  return {
    rules: api.media.rules.handler(async () => servedDescriptors()),
  };
}
