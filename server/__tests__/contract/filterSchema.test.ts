import { DataTypes, FilterSchema, RuleKeys } from '@contract/schemas';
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
});
