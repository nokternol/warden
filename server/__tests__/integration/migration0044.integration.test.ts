/**
 * Verifies the migration that lets a run outlive its automation: every run and run item is kept
 * through the table rebuild, and deleting an automation afterwards keeps its runs.
 */
import type { Client } from '@libsql/client';
import { afterEach, describe, expect, it } from 'vitest';
import { applyMigration, databaseBefore } from '../database/migrationHarness';

const TAG = '0044_runs_outlive_automations';
let client: Client | undefined;

afterEach(() => {
  client?.close();
  client = undefined;
});

async function count(table: string): Promise<unknown> {
  return (await client!.execute(`SELECT count(*) AS n FROM ${table}`)).rows[0].n;
}

describe('migration 0044: runs outlive their automation', () => {
  it('keeps every run and run item, and keeps them when the automation is deleted later', async () => {
    client = await databaseBefore(TAG);
    await client.executeMultiple(`
      INSERT INTO automations (id, name, taskId, schedule) VALUES (1, 'Nightly', 'unmonitorMovie', '0 2 * * *');
      INSERT INTO automation_runs (id, automationId, status, itemCount) VALUES (1, 1, 'success', 1);
      INSERT INTO automation_run_items (runId, title, year) VALUES (1, 'Heat', 1995);
    `);

    await applyMigration(client, TAG);

    expect([await count('automation_runs'), await count('automation_run_items')]).toEqual([1, 1]);
    await client.execute('DELETE FROM automations WHERE id = 1');
    expect([await count('automation_runs'), await count('automation_run_items')]).toEqual([1, 1]);
  });
});
