import { DataTypes, type Filter, RuleKeys } from '@contract/schemas';
import { describe, expectTypeOf, it } from 'vitest';

// Type tests: Vitest checks these with the compiler (typecheck mode); nothing runs.
describe('a filter written in code', () => {
  it("is checked against its rule's value type", () => {
    // @ts-expect-error a text value does not fit a rule that takes a number
    const textForNumber: Filter = {
      ruleKey: RuleKeys.requestStatus,
      dataType: DataTypes.number,
      value: '2',
    };
    // @ts-expect-error a rule key that names no rule is not a filter
    const unknownKey: Filter = { ruleKey: 'notARule', dataType: DataTypes.number, value: 2 };
    const valid: Filter = { ruleKey: RuleKeys.requestStatus, dataType: DataTypes.number, value: 2 };
    expectTypeOf([textForNumber, unknownKey, valid]).toBeArray();
  });
});
