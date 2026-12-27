import { additionTheme } from '@tests/factories/anyProgram';
import { describe, expect, it } from 'vitest';
import { reasonOf } from '../index';

describe('AdditionCard', () => {
  it.each([
    [['musical', 'princess'], 'Matches musical and princess'],
    [['musical', 'princess', 'magic'], 'Matches musical, princess and 1 more'],
    [['musical', 'princess', 'magic', 'wish'], 'Matches musical, princess and 2 more'],
  ])('says why a film matching %j is listed', (names, reason) => {
    expect(reasonOf(names.map((name) => additionTheme({ name })))).toBe(reason);
  });
});
