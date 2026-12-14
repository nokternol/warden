import { readRunsUrl, runsUrlOver } from '@app/lib/runsUrl';
import { describe, expect, it } from 'vitest';

describe('readRunsUrl', () => {
  it('reads a whole number as that automation', () => {
    expect(readRunsUrl({ automationId: '3' })).toBe(3);
  });

  it.each([
    { name: 'no parameter', address: {} },
    { name: 'empty text', address: { automationId: '' } },
    { name: 'text that is not a number', address: { automationId: 'x' } },
    { name: 'a negative number', address: { automationId: '-1' } },
    { name: 'a fraction', address: { automationId: '1.5' } },
    { name: 'a repeated parameter', address: { automationId: ['3', '4'] } },
  ])('reads every automation from an address with $name', ({ address }) => {
    expect(readRunsUrl(address)).toBeUndefined();
  });
});

describe('runsUrlOver', () => {
  it('writes the chosen automation over the address, keeping every other parameter', () => {
    expect(runsUrlOver({ automationId: '3', source: 'dashboard' }, 4)).toStrictEqual({
      automationId: '4',
      source: 'dashboard',
    });
  });
});

describe('runsUrlOver for every automation', () => {
  it('removes the parameter for every automation, keeping every other parameter', () => {
    expect(runsUrlOver({ automationId: '3', source: 'dashboard' }, undefined)).toStrictEqual({
      source: 'dashboard',
    });
  });
});
