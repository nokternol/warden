import { isAnotherServer } from '@server/modules/providers/providerForget';
import { describe, expect, it } from 'vitest';

/**
 * Which saved providers a call would reach another server with. Any setting a call is made with
 * has a new value; the tasks a provider has enabled do not change what it reads.
 */

const saved = {
  url: 'http://old:7878/api/v3',
  apiKey: 'k1',
  settings: { enabledTasks: ['triggerSearch'], userId: 'u1' },
};

describe('isAnotherServer', () => {
  it.each([
    ['scheme', { url: 'https://old:7878/api/v3' }],
    ['machine', { url: 'http://new:7878/api/v3' }],
    ['port', { url: 'http://old:7879/api/v3' }],
    ['URL base', { url: 'http://old:7878/radarr/api/v3' }],
    ['key', { apiKey: 'k2' }],
    ['user', { settings: { enabledTasks: ['triggerSearch'], userId: 'u2' } }],
    ['user removed', { settings: { enabledTasks: ['triggerSearch'] } }],
    ['a setting this rule does not know', { settings: { ...saved.settings, region: 'x' } }],
  ])('is another server: %s', (_, change) => {
    expect(isAnotherServer(saved, { ...saved, ...change })).toBe(true);
  });

  it.each([
    ['the same values', saved, { ...saved }],
    ['tasks enabled', saved, { ...saved, settings: { enabledTasks: [], userId: 'u1' } }],
    [
      'no settings, and only tasks',
      { ...saved, settings: null },
      { ...saved, settings: { enabledTasks: ['a'] } },
    ],
    [
      'no user, and an empty one',
      { ...saved, settings: null },
      { ...saved, settings: { userId: '' } },
    ],
  ])('is the same server: %s', (_, before, after) => {
    expect(isAnotherServer(before, after)).toBe(false);
  });
});
