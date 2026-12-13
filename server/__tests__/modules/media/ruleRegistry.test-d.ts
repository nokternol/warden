import type { RangeValue, RuleKeys } from '@contract/schemas';
import type { RuleOf, RulesByKey } from '@server/modules/media/ruleRegistry';
import { describe, expectTypeOf, it } from 'vitest';

// Type tests: Vitest checks these with the compiler (typecheck mode); nothing runs.
type YearTest = RuleOf<typeof RuleKeys.year>['predicate'];
type MediaRecord = Parameters<YearTest>[0];

describe('the rule registry', () => {
  it('a registry missing a rule key is not a registry', () => {
    expectTypeOf<Omit<RulesByKey, typeof RuleKeys.title>>().not.toExtend<RulesByKey>();
  });

  it("a rule's test takes its own data type's value", () => {
    expectTypeOf<(item: MediaRecord, value: RangeValue) => boolean>().toExtend<YearTest>();
  });

  it("a rule's test cannot take another data type's value", () => {
    expectTypeOf<(item: MediaRecord, value: boolean) => boolean>().not.toExtend<YearTest>();
  });
});
