import { ContentTypeSchema, RuleKeys } from '@contract/schemas';
import type { RuleOf, RulesByKey } from '@server/modules/media/ruleRegistry';
import { describe, expectTypeOf, it } from 'vitest';

// Type tests: Vitest checks these with the compiler (typecheck mode); nothing runs.
describe('the rule registry', () => {
  it('a registry missing a rule key does not compile', () => {
    // @ts-expect-error a registry must hold an entry for every rule key
    const missingKeys: RulesByKey = {};
    expectTypeOf(missingKeys).toBeObject();
  });

  it("a rule whose test takes another data type's value does not compile", () => {
    const yearRule: RuleOf<typeof RuleKeys.year> = {
      key: RuleKeys.year,
      label: 'Year',
      contentTypes: [ContentTypeSchema.enum.movie],
      reads: 'catalog',
      // @ts-expect-error year is a range rule, so its test cannot take a boolean value
      predicate: (_item, value: boolean) => value,
    };
    expectTypeOf(yearRule.key).toEqualTypeOf<typeof RuleKeys.year>();
  });
});
