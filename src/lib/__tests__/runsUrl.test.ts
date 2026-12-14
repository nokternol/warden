import { readRunsUrl } from '@app/lib/runsUrl';
import { describe, expect, it } from 'vitest';

describe('readRunsUrl', () => {
  it('reads a whole number as that automation', () => {
    expect(readRunsUrl({ automationId: '3' })).toBe(3);
  });
});
