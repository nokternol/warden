import { FilterSchema, RuleKeys } from '@contract/schemas';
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
});
