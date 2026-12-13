import { isOfferedProviderType, scope } from '@contract/scope';
import { MEDIA_RULES, type MediaRule } from '@server/modules/media';
import type { Library } from '@server/modules/media/libraryCache';
import { describeRule, suppliersOf } from '@server/modules/media/ruleRegistry';
import { describe, expect, it } from 'vitest';

const RULES: readonly MediaRule[] = Object.values(MEDIA_RULES).flat();

/** A library copy holding nothing: no providers, titles or lists. */
const EMPTY_LIBRARY: Library = {
  copies: { movie: [], series: [] },
  providers: [],
  records: [],
  lists: new Map(),
  version: 0,
};

/** A rule the server can never serve: it has no control, or no supplier of an offered type. */
function cannotBeOffered(rule: MediaRule): boolean {
  return (
    describeRule(rule, EMPTY_LIBRARY, scope) === undefined ||
    !suppliersOf(rule).some((type) => isOfferedProviderType(scope, type))
  );
}

describe('the scope declaration of deferred rules', () => {
  it('lists exactly the rules that have no control or no supplier among offered types', () => {
    const unofferable = [...new Set(RULES.filter(cannotBeOffered).map((r) => r.key))].sort();

    expect([...scope.deferred.rules].sort()).toEqual(unofferable);
  });
});
