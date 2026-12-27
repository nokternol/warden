import {
  foundTheme,
  foundTitle,
  MetadataProviderType,
  metadataProviders,
} from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { forgetProvider, isAnotherServer } from '@server/modules/providers/providerForget';
import { appConfig } from '@tests/factories/serverOnly';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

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

describe('forgetProvider', () => {
  beforeEach(async () => {
    await initializeDatabase(appConfig());
  });
  afterEach(async () => {
    await _resetDatabase();
  });

  it('forgets what a title finder found', async () => {
    const db = getDb();
    const [{ id }] = await db
      .insert(metadataProviders)
      .values({ type: MetadataProviderType.SEERR, name: 'Seerr', url: 'http://seerr' })
      .returning({ id: metadataProviders.id });
    await db.insert(foundTheme).values({ providerId: id, name: 'heist', themeId: 9 });
    await db.insert(foundTitle).values({
      providerId: id,
      contentType: 'movie',
      tmdbId: 1,
      title: 'Heat',
      keywords: '[]',
      readAt: 1,
    });

    for (const query of forgetProvider(db, id)) await query;

    expect(await db.select().from(foundTheme)).toEqual([]);
    expect(await db.select().from(foundTitle)).toEqual([]);
  });
});
