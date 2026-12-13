import { DataTypes, type Filter, FilterSchema, RuleKeys } from '@contract/schemas';
import { describe, expect, it } from 'vitest';

describe('a filter', () => {
  it('is refused when a request-status value is text', () => {
    const result = FilterSchema.safeParse({ ruleKey: RuleKeys.requestStatus, value: '2' });
    expect(result.success).toBe(false);
  });

  it('is accepted when a request-status value is a number', () => {
    const result = FilterSchema.safeParse({ ruleKey: RuleKeys.requestStatus, value: 2 });
    expect(result.success).toBe(true);
    expect(result.data?.value).toBe(2);
  });

  it('naming no rule is refused with an error naming the key', () => {
    const result = FilterSchema.safeParse({ ruleKey: 'notARule', value: 2 });
    expect(result.success).toBe(false);
    const message = result.error?.issues.map((issue) => issue.message).join(' ');
    expect(message).toContain('notARule');
  });

  it("sent without a data type is given its rule's data type", () => {
    const result = FilterSchema.safeParse({ ruleKey: RuleKeys.year, value: { min: 1990 } });
    expect(result.success).toBe(true);
    expect(result.data?.dataType).toBe(DataTypes.range);
  });

  it("a data type that is not its rule's is refused", () => {
    const result = FilterSchema.safeParse({
      ruleKey: RuleKeys.year,
      dataType: DataTypes.number,
      value: { min: 1990 },
    });
    expect(result.success).toBe(false);
  });

  it('a field its rule does not have is refused', () => {
    const result = FilterSchema.safeParse({
      ruleKey: RuleKeys.requestStatus,
      value: 2,
      extra: true,
    });
    expect(result.success).toBe(false);
  });

  // The typecheck in the git hook is what enforces this block.
  it("is checked against its rule's value type when written in code", () => {
    // @ts-expect-error a text value does not fit a rule that takes a number
    const textForNumber: Filter = {
      ruleKey: RuleKeys.requestStatus,
      dataType: DataTypes.number,
      value: '2',
    };
    // @ts-expect-error a rule key that names no rule is not a filter
    const unknownKey: Filter = { ruleKey: 'notARule', dataType: DataTypes.number, value: 2 };
    const valid: Filter = {
      ruleKey: RuleKeys.requestStatus,
      dataType: DataTypes.number,
      value: 2,
    };
    expect(valid.value).toBe(2);
    expect([textForNumber, unknownKey]).toHaveLength(2);
  });

  it('with the wrong value for its rule is refused with an error about the value, not the key', () => {
    const result = FilterSchema.safeParse({ ruleKey: RuleKeys.requestStatus, value: 'x' });
    expect(result.success).toBe(false);
    const message = result.error?.issues.map((issue) => issue.message).join(' ');
    expect(message).not.toContain('Unknown filter rule key');
    expect(message).toContain(DataTypes.number);
  });

  it('that is not an object is refused, not thrown', () => {
    for (const input of [null, 'year']) {
      const result = FilterSchema.safeParse(input);
      expect(result.success).toBe(false);
      const message = result.error?.issues.map((issue) => issue.message).join(' ');
      expect(message).toContain('object');
    }
  });

  it('with no rule key is refused with an error saying its rule key is missing', () => {
    const result = FilterSchema.safeParse({ value: 2 });
    expect(result.success).toBe(false);
    const message = result.error?.issues.map((issue) => issue.message).join(' ');
    expect(message).toContain('rule key');
    expect(message).not.toContain('Unknown');
  });
});
