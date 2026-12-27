import { automations } from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { ensureSystemJobs } from '@server/modules/system/ensureSystemJobs';
import { appConfig } from '@tests/factories/serverOnly';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const testConfig = appConfig();

describe('ensureSystemJobs()', () => {
  beforeEach(async () => {
    await initializeDatabase(testConfig);
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  it('inserts system:identity-resolution when absent', async () => {
    const db = getDb();
    await ensureSystemJobs(db);

    const rows = await db
      .select()
      .from(automations)
      .where(eq(automations.taskId, 'system:identity-resolution'));

    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('system');
    expect(rows[0].schedule).toBe('0 * * * *');
  });

  it('is idempotent — calling twice still yields exactly 2 system rows', async () => {
    const db = getDb();
    await ensureSystemJobs(db);
    await ensureSystemJobs(db);

    const rows = await db.select().from(automations).where(eq(automations.kind, 'system'));

    expect(rows).toHaveLength(2);
  });

  it('does not schedule a deferred job, and removes one scheduled before', async () => {
    const db = getDb();
    await db.insert(automations).values({
      name: 'Library additions',
      taskId: 'system:additions',
      schedule: '30 4 * * *',
      kind: 'system',
    });

    await ensureSystemJobs(db);

    const rows = await db
      .select()
      .from(automations)
      .where(eq(automations.taskId, 'system:additions'));
    expect(rows).toEqual([]);
  });

  it('inserts system:enrichment when absent', async () => {
    const db = getDb();
    await ensureSystemJobs(db);

    const rows = await db
      .select()
      .from(automations)
      .where(eq(automations.taskId, 'system:enrichment'));

    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('system');
    expect(rows[0].schedule).toBe('0 */6 * * *');
  });

  it('gives system automations display names', async () => {
    const db = getDb();
    await ensureSystemJobs(db);

    const rows = await db.select().from(automations).where(eq(automations.kind, 'system'));

    expect(rows.map((row) => row.name).sort()).toEqual(['Catalog refresh', 'Enrichment']);
  });

  it('renames a row seeded under its task id, without adding a second', async () => {
    const db = getDb();
    await db.insert(automations).values({
      name: 'system:enrichment',
      taskId: 'system:enrichment',
      schedule: '0 */6 * * *',
      kind: 'system',
    });

    await ensureSystemJobs(db);

    const rows = await db
      .select()
      .from(automations)
      .where(eq(automations.taskId, 'system:enrichment'));
    expect(rows.map((row) => row.name)).toEqual(['Enrichment']);
  });

  it('leaves a stored system job on its own schedule', async () => {
    const db = getDb();
    await db.insert(automations).values({
      name: 'system:enrichment',
      taskId: 'system:enrichment',
      schedule: '15 3 * * *',
      kind: 'system',
    });

    await ensureSystemJobs(db);

    const [row] = await db
      .select({ schedule: automations.schedule })
      .from(automations)
      .where(eq(automations.taskId, 'system:enrichment'));
    expect(row.schedule).toBe('15 3 * * *');
  });
});
