import { mediaIdentity } from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { appConfig } from '@tests/factories/serverOnly';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const testConfig = appConfig();

describe('media_identity table', () => {
  beforeEach(async () => {
    await initializeDatabase(testConfig);
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  it('survives a round-trip for a movie group', async () => {
    const db = getDb();
    const [row] = await db
      .insert(mediaIdentity)
      .values({ contentType: 'movie', tmdbId: 100, imdbId: 'tt1234567' })
      .returning();

    expect(row.contentType).toBe('movie');
    expect(row.tmdbId).toBe(100);
    expect(row.imdbId).toBe('tt1234567');
    expect(row.id).toBeTypeOf('number');
  });

  it('enforces one movie group per tmdbId', async () => {
    const db = getDb();
    await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 1 });
    await expect(
      db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 1 })
    ).rejects.toThrow();
  });
});
