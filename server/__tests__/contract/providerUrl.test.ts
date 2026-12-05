import { hostOf } from '@contract/providerUrl';
import { describe, expect, it } from 'vitest';

describe('provider URLs', () => {
  it('recovers the host from a stored URL', () => {
    expect(hostOf('http://radarr:7878/api/v3', '/api/v3')).toBe('http://radarr:7878');
    expect(hostOf('http://plex:32400', '')).toBe('http://plex:32400');
    expect(hostOf('http://custom:1/other', '/api/v3')).toBe('http://custom:1/other');
  });
});
