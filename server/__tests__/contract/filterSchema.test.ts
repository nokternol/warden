import { DataTypes, FilterSchema, RequestStatuses, RuleKeys } from '@contract/schemas';
import { assert, describe, expect, it } from 'vitest';

describe('a filter', () => {
  it('refuses a tags filter that chooses one minted id twice', () => {
    const parsed = FilterSchema.safeParse({
      ruleKey: RuleKeys.tagIds,
      dataType: DataTypes['instance-ids'],
      value: [
        { providerId: 1, id: 5 },
        { providerId: 1, id: 5 },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  it('accepts one id chosen in two instances', () => {
    const parsed = FilterSchema.safeParse({
      ruleKey: RuleKeys.tagIds,
      dataType: DataTypes['instance-ids'],
      value: [
        { providerId: 1, id: 5 },
        { providerId: 2, id: 5 },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it('accepts chosen names as a list, keeping each exactly as written', () => {
    const names = ['Crouching Tiger, Hidden Dragon Collection', ' Padded '];
    const result = FilterSchema.safeParse({ ruleKey: RuleKeys.collectionName, value: names });
    assert(result.success);
    expect(result.data.value).toEqual(names);
  });

  it.each([
    ['joined text', 'Drama,Horror'],
    ['an empty list', []],
    ['an empty name', ['Drama', '']],
    ['one name twice', ['Drama', 'Drama']],
  ])('refuses chosen names sent as %s', (_label, value) => {
    const result = FilterSchema.safeParse({ ruleKey: RuleKeys.collectionName, value });
    expect(result.success).toBe(false);
  });

  it('is refused when a request-status value is a number', () => {
    const result = FilterSchema.safeParse({ ruleKey: RuleKeys.requestStatus, value: 2 });
    expect(result.success).toBe(false);
  });

  it('is accepted when a request-status value is one of its words', () => {
    const result = FilterSchema.safeParse({
      ruleKey: RuleKeys.requestStatus,
      value: RequestStatuses.approved,
    });
    assert(result.success);
    expect(result.data.value).toBe('approved');
  });

  it('naming no rule is refused with an error naming the key', () => {
    const result = FilterSchema.safeParse({ ruleKey: 'notARule', value: 2 });
    assert(!result.success);
    const message = result.error.issues.map((issue) => issue.message).join(' ');
    expect(message).toContain('notARule');
  });

  it("sent without a data type is given its rule's data type", () => {
    const result = FilterSchema.safeParse({ ruleKey: RuleKeys.year, value: { min: 1990 } });
    assert(result.success);
    expect(result.data.dataType).toBe(DataTypes.range);
  });

  it("a data type that is not its rule's is refused", () => {
    const result = FilterSchema.safeParse({
      ruleKey: RuleKeys.year,
      dataType: DataTypes.string,
      value: { min: 1990 },
    });
    expect(result.success).toBe(false);
  });

  it('a field its rule does not have is refused', () => {
    const result = FilterSchema.safeParse({
      ruleKey: RuleKeys.requestStatus,
      value: RequestStatuses.approved,
      extra: true,
    });
    expect(result.success).toBe(false);
  });

  it('with the wrong value for its rule is refused with an error about the value, not the key', () => {
    const result = FilterSchema.safeParse({ ruleKey: RuleKeys.requestStatus, value: 'x' });
    assert(!result.success);
    const message = result.error.issues.map((issue) => issue.message).join(' ');
    expect(message).not.toContain('Unknown filter rule key');
    expect(message).toContain(RequestStatuses.approved);
  });

  it('that is not an object is refused, not thrown', () => {
    for (const input of [null, 'year']) {
      const result = FilterSchema.safeParse(input);
      assert(!result.success);
      const message = result.error.issues.map((issue) => issue.message).join(' ');
      expect(message).toContain('object');
    }
  });

  it('with no rule key is refused with an error saying its rule key is missing', () => {
    const result = FilterSchema.safeParse({ value: 2 });
    assert(!result.success);
    const message = result.error.issues.map((issue) => issue.message).join(' ');
    expect(message).toContain('rule key');
    expect(message).not.toContain('Unknown');
  });
});
