import { DataTypes, type Filter, RequestStatuses, RuleKeys } from '@contract/schemas';
import { describe, expectTypeOf, it } from 'vitest';

// Type tests: Vitest checks these with the compiler (typecheck mode); nothing runs.
describe('a filter written in code', () => {
  it("is a filter when its value fits its rule's value type", () => {
    const filter = {
      ruleKey: RuleKeys.requestStatus,
      dataType: DataTypes.string,
      value: RequestStatuses.approved,
    };
    expectTypeOf(filter).toExtend<Filter>();
  });

  it('is not a filter when a number is given to a rule that takes a word', () => {
    const filter = { ruleKey: RuleKeys.requestStatus, dataType: DataTypes.string, value: 2 };
    expectTypeOf(filter).not.toExtend<Filter>();
  });

  it('is not a filter when its rule key names no rule', () => {
    const filter = { ruleKey: 'notARule', dataType: DataTypes.string, value: 2 };
    expectTypeOf(filter).not.toExtend<Filter>();
  });
});
