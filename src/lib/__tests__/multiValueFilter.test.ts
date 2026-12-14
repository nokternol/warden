import { parseMintedIds, parseStrings, toCsv } from '@app/lib/multiValueFilter';
import { describe, expect, it } from 'vitest';

describe('multi-value filter codec', () => {
  it('reads a comma-separated list of instance and id pairs back as minted ids', () => {
    expect(parseMintedIds('1:2,3:30')).toEqual([
      { providerId: 1, id: 2 },
      { providerId: 3, id: 30 },
    ]);
  });

  it('reads nothing from an absent or empty value', () => {
    expect(parseMintedIds(undefined)).toEqual([]);
    expect(parseMintedIds('')).toEqual([]);
    expect(parseStrings(undefined)).toEqual([]);
    expect(parseStrings('')).toEqual([]);
  });

  it('drops the parts that are not a minted id and keeps the readable ones', () => {
    expect(parseMintedIds('1:2, x ,3,0:1,1:0,2:2.5,1:2:3,-1:4, 4:7 ')).toEqual([
      { providerId: 1, id: 2 },
      { providerId: 4, id: 7 },
    ]);
  });

  it('reads trimmed, non-empty strings', () => {
    expect(parseStrings('Drama, Sci-Fi ,,Action')).toEqual(['Drama', 'Sci-Fi', 'Action']);
  });

  it('writes a selection as a comma-separated value, and an empty selection as undefined', () => {
    expect(toCsv([1, 2])).toBe('1,2');
    expect(toCsv(['Drama', 'Sci-Fi'])).toBe('Drama,Sci-Fi');
    expect(toCsv([])).toBeUndefined();
  });
});
