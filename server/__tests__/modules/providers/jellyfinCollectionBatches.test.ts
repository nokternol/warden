import { getChildLogger } from '@server/kernel/logger';
import { JellyfinProvider } from '@server/modules/providers/connections/jellyfinProvider';
import type { TargetResult } from '@server/modules/providers/taskReport';
import { scriptedService } from '@tests/helpers/scriptedService';
import { describe, expect, it } from 'vitest';

const ADDRESS = 'http://jellyfin.test';
const saved = { name: 'Jellyfin', url: ADDRESS, apiKey: 'key', settings: { userId: 'owner' } };
const provider = new JellyfinProvider(saved, getChildLogger('TestJellyfinBatches'));

/** Jellyfin's web server refuses a request whose first line is longer than this. */
const LONGEST_REQUEST_LINE = 8_192;

/** Ids as long as Jellyfin's own: 32 characters. */
const titles = (count: number) =>
  Array.from({ length: count }, (_, i) => String(i + 1).padStart(32, '0'));

/** A Jellyfin server that refuses the batch holding `refuses`, and any address too long. */
function jellyfin(refuses?: string) {
  const service = scriptedService(ADDRESS, ({ query, addressLength }) => {
    if (addressLength > LONGEST_REQUEST_LINE) return { status: 414 };
    const ids = query.get('ids')?.split(',') ?? [];
    return { status: refuses !== undefined && ids.includes(refuses) ? 400 : 204 };
  });
  return {
    mostAtOnce: service.mostAtOnce,
    calls: () => service.requests.map(({ method, path }) => `${method} ${path}`),
    batches: () => service.requests.map(({ query }) => query.get('ids')?.split(',')),
  };
}

const run = (taskId: string, ids: string[]) =>
  provider
    .tasks()
    .find((task) => task.id === taskId)!
    .run(ids, 'marvel');

const done: TargetResult = { outcome: 'done' };

describe.each([
  { taskId: 'addToCollection', method: 'POST' },
  { taskId: 'removeFromCollection', method: 'DELETE' },
])('Changing a Jellyfin collection with $taskId', ({ taskId, method }) => {
  it.each([
    { count: 1, sizes: [1] },
    { count: 100, sizes: [100] },
    { count: 101, sizes: [100, 1] },
    { count: 300, sizes: [100, 100, 100] },
  ])('sends $count titles in turn, at most 100 in a request', async ({ count, sizes }) => {
    const service = jellyfin();
    const ids = titles(count);

    const report = await run(taskId, ids);

    expect(service.batches().map((batch) => batch?.length)).toEqual(sizes);
    expect(service.batches().flat()).toEqual(ids);
    expect(service.calls()).toEqual(sizes.map(() => `${method} /Collections/marvel/Items`));
    expect(service.mostAtOnce()).toBe(1);
    expect(report).toEqual(new Map(ids.map((id) => [id, done])));
  });

  it('reports only the refused batch as not done, and still sends the rest', async () => {
    const ids = titles(300);
    const service = jellyfin(ids[150]);

    const report = await run(taskId, ids);

    const refused: TargetResult = {
      outcome: 'notDone',
      reason: 'Jellyfin answered with an error (400)',
    };
    expect(service.batches()).toHaveLength(3);
    expect(report).toEqual(new Map(ids.map((id, i) => [id, i >= 100 && i < 200 ? refused : done])));
  });

  it('sends nothing when there are no titles', async () => {
    const service = jellyfin();
    expect(await run(taskId, [])).toEqual(new Map());
    expect(service.calls()).toEqual([]);
  });
});
