import type { Client } from '@libsql/client';
import { afterEach, describe, expect, it } from 'vitest';
import { applyMigration, databaseBefore } from './migrationHarness';

const TAG = '0047_filter_values_read_back_exactly';
let client: Client | undefined;

afterEach(() => {
  client?.close();
  client = undefined;
});

describe('migration 0047: filter values read back exactly', () => {
  it("stored filter values are rewritten to the text their rule's data type reads back", async () => {
    client = await databaseBefore(TAG);
    await client.executeMultiple(`
      INSERT INTO media_queries (id, name, contentType) VALUES (1, 'Q', 'movie');
      INSERT INTO media_query_filter_values (mediaQueryId, ruleKey, value) VALUES
        (1, 'watched', '1'),
        (1, 'hasFile', 'yes'),
        (1, 'monitored', 'true'),
        (1, 'isFavorite', 'false'),
        (1, 'requestStatus', ''),
        (1, 'requestStatus', '3'),
        (1, 'title', '1');
    `);

    await applyMigration(client, TAG);

    const rows = await client.execute(
      'SELECT ruleKey, value FROM media_query_filter_values ORDER BY id'
    );
    expect(rows.rows.map((r) => [r.ruleKey, r.value])).toEqual([
      ['watched', 'true'],
      ['hasFile', 'false'],
      ['monitored', 'true'],
      ['isFavorite', 'false'],
      ['requestStatus', '0'],
      ['requestStatus', '3'],
      ['title', '1'],
    ]);
  });
});
