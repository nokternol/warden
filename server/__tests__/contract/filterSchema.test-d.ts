import { DataTypes, type Filter, RuleKeys } from '@contract/schemas';
import { describe, expectTypeOf, it } from 'vitest';

// Type tests: Vitest checks these with the compiler (typecheck mode); nothing runs.
describe('a filter written in code', () => {
  it("is a filter when its value fits its rule's value type", () => {
    const filter = { ruleKey: RuleKeys.requestStatus, dataType: DataTypes.number, value: 2 };
    expectTypeOf(filter).toExtend<Filter>();
  });

  it('is not a filter when a text value is given to a rule that takes a number', () => {
    const filter = { ruleKey: RuleKeys.requestStatus, dataType: DataTypes.number, value: '2' };
    expectTypeOf(filter).not.toExtend<Filter>();
  });

  it('is not a filter when its rule key names no rule', () => {
    const filter = { ruleKey: 'notARule', dataType: DataTypes.number, value: 2 };
    expectTypeOf(filter).not.toExtend<Filter>();
  });
});
