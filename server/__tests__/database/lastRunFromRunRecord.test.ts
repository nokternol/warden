import type { Client } from '@libsql/client';
import { describe, expect, it } from 'vitest';
import { applyMigration, columnNames, databaseBefore } from './migrationHarness';

const MIGRATION = '0042_last_run_from_run_record';

async function rows(client: Client, query: string) {
  return (await client.execute(query)).rows.map((r) => ({ ...r }));
}

async function seedAutomation(
  client: Client,
  id: number,
  lastRun: { at: string; itemCount: number; status: string; error?: string } | null
) {
  await client.execute({
    sql: `INSERT INTO automations
            (id, name, taskId, schedule, kind, lastRunAt, lastRunItemCount, lastRunStatus, lastRunError)
          VALUES (?, ?, 'unmonitorMovie', '0 * * * *', 'user', ?, ?, ?, ?)`,
    args: [
      id,
      `Automation ${id}`,
      lastRun?.at ?? null,
      lastRun?.itemCount ?? null,
      lastRun?.status ?? null,
      lastRun?.error ?? null,
    ],
  });
}

describe('migration 0042 — an automation’s last run is read from its run record', () => {
  it('keeps a last run with no executed run behind it as a run, started when it ran', async () => {
    const client = await databaseBefore(MIGRATION);
    await seedAutomation(client, 1, {
      at: '2026-06-03T02:00:00.123Z',
      itemCount: 3,
      status: 'error',
      error: 'Radarr timed out',
    });
    await seedAutomation(client, 2, {
      at: '2026-06-04T02:00:00.000Z',
      itemCount: 5,
      status: 'success',
    });
    await client.execute(
      "INSERT INTO automation_runs (automationId, ranAt, status, error) VALUES (2, '2026-06-01 02:00:00', 'skipped', 'Not ready')"
    );

    await applyMigration(client, MIGRATION);

    expect(
      await rows(
        client,
        `SELECT automationId, ranAt, status, itemCount, error, kind FROM automation_runs
         WHERE status != 'skipped' ORDER BY automationId`
      )
    ).toEqual([
      {
        automationId: 1,
        ranAt: '2026-06-03 02:00:00',
        status: 'error',
        itemCount: 3,
        error: 'Radarr timed out',
        kind: 'user',
      },
      {
        automationId: 2,
        ranAt: '2026-06-04 02:00:00',
        status: 'success',
        itemCount: 5,
        error: null,
        kind: 'user',
      },
    ]);
  });

  it('adds no run for an automation whose last run is already in its run record, or that never ran', async () => {
    const client = await databaseBefore(MIGRATION);
    await seedAutomation(client, 1, {
      at: '2026-06-03T02:00:05.000Z',
      itemCount: 3,
      status: 'success',
    });
    await client.execute(
      "INSERT INTO automation_runs (automationId, ranAt, status, itemCount) VALUES (1, '2026-06-03 02:00:00', 'success', 3)"
    );
    await seedAutomation(client, 2, null);

    await applyMigration(client, MIGRATION);

    expect(await rows(client, 'SELECT automationId FROM automation_runs')).toEqual([
      { automationId: 1 },
    ]);
  });

  it('drops the stored last-run columns', async () => {
    const client = await databaseBefore(MIGRATION);

    await applyMigration(client, MIGRATION);

    expect(
      (await columnNames(client, 'automations')).filter((c) => c.startsWith('lastRun'))
    ).toEqual([]);
  });
});
