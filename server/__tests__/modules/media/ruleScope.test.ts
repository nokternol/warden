import { type RuleKey, RuleKeys } from '@contract/schemas';
import { isOfferedProviderType, scope } from '@contract/scope';
import { MEDIA_RULES } from '@server/modules/media';
import type { Library } from '@server/modules/media/libraryCache';
import { describeRule, getRule, suppliersOf } from '@server/modules/media/ruleRegistry';
import { describe, expect, it } from 'vitest';

/** A library copy holding nothing: no providers, titles or lists. */
const EMPTY_LIBRARY: Library = {
  copies: { movie: [], series: [] },
  providers: [],
  records: [],
  lists: new Map(),
  version: 0,
};

/** A rule key the server can never serve: a case of it has no control, or none of its content
 *  types has a supplier of an offered type. */
function cannotBeOffered(key: RuleKey): boolean {
  const entry = MEDIA_RULES[key];
  const descriptors = describeRule(entry, EMPTY_LIBRARY, scope);
  if (descriptors.length < Object.keys(entry).length) return true;
  return !descriptors.some(({ contentTypes }) =>
    contentTypes.some((c) => {
      const rule = getRule(key, c);
      return (
        rule !== undefined && suppliersOf(rule, c).some((t) => isOfferedProviderType(scope, t))
      );
    })
  );
}

describe('the scope declaration of deferred rules', () => {
  it('lists exactly the rules that have no control or no supplier among offered types', () => {
    const unofferable = Object.values(RuleKeys).filter(cannotBeOffered).sort();

    expect([...scope.deferred.rules].sort()).toEqual(unofferable);
  });
});
