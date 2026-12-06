/**
 * Verifies the migration that stores on each run the name of the automation that ran: every
 * existing run takes its automation's name.
 */
import type { Client } from '@libsql/client';
import { afterEach, describe, expect, it } from 'vitest';
import { applyMigration, databaseBefore } from '../database/migrationHarness';

const TAG = '0045_run_names_its_automation';
let client: Client | undefined;

afterEach(() => {
  client?.close();
  client = undefined;
});

describe('migration 0045: a run names its automation', () => {
  it('names every existing run by its automation', async () => {
    client = await databaseBefore(TAG);
    await client.executeMultiple(`
      INSERT INTO automations (id, name, taskId, schedule) VALUES (1, 'Nightly', 'unmonitorMovie', '0 2 * * *');
      INSERT INTO automation_runs (id, automationId, status) VALUES (1, 1, 'success');
    `);

    await applyMigration(client, TAG);

    const { rows } = await client.execute('SELECT automationName FROM automation_runs');
    expect(rows.map((r) => r.automationName)).toEqual(['Nightly']);
  });
});
