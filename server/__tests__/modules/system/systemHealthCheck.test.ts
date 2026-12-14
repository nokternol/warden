import { automations } from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { systemHealthCheck } from '@server/modules/system/systemHealthCheck';
import { appConfig } from '@tests/factories/serverOnly';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const testConfig = appConfig();

describe('systemHealthCheck()', () => {
  beforeEach(async () => {
    await initializeDatabase(testConfig);
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  it('resolves without error and seeds system jobs', async () => {
    const db = getDb();
    await expect(systemHealthCheck(db)).resolves.toBeUndefined();

    const systemRows = await db
      .select({ name: automations.name })
      .from(automations)
      .where(eq(automations.kind, 'system'));

    expect(systemRows).toHaveLength(2);
  });
});
