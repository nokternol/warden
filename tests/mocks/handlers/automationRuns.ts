import { contract } from '@contract/index';
import type { AutomationRunDto, RunItemDto } from '@contract/schemas';
import { automationRun, runItem } from '@tests/factories/anyProgram';
import { mockProcedure } from '../contract';

export const mockRuns: AutomationRunDto[] = [
  automationRun({
    id: 1,
    automationId: 1,
    automationName: 'Nightly Cleanup',
    task: { label: 'Unmonitor movie', provider: 'Radarr' },
    ranAt: '2026-06-04T02:00:00.000Z',
    status: 'success',
    itemCount: 5,
    freshness: { asOf: 1780531200, stale: [] },
  }),
  automationRun({
    id: 2,
    automationId: 1,
    automationName: 'Nightly Cleanup',
    task: { label: 'Unmonitor movie', provider: 'Radarr' },
    ranAt: '2026-06-03T02:00:00.000Z',
    status: 'error',
    itemCount: 0,
    error: 'Connection refused',
  }),
];

/** What each mock run targeted, keyed by run id; one item has since left its source. */
export const mockRunItems: Record<number, RunItemDto[]> = {
  1: [
    runItem({ id: 11, mediaItemId: 11, title: 'Alien', year: 1979 }),
    runItem({ id: 12, mediaItemId: 12, title: 'Brazil', year: 1985 }),
    runItem({ id: 13, mediaItemId: 13, title: 'Collateral', year: 2004 }),
    runItem({ id: 14, mediaItemId: 14, title: 'Heat', year: 1995, deleted: true }),
    runItem({ id: 15, mediaItemId: 15, title: 'Ronin', year: 1998 }),
  ],
  2: [],
};

/** One page of `rows`, windowed by the request's `limit`/`offset` search params. */
function pageOf<T>(request: Request, rows: T[]): { data: T[]; total: number } {
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get('limit') ?? '50');
  const offset = Number(url.searchParams.get('offset') ?? '0');
  return { data: rows.slice(offset, offset + limit), total: rows.length };
}

export const automationRunHandlers = [
  mockProcedure(contract.automations.runs, ({ request }) => pageOf(request, mockRuns)),
  mockProcedure(contract.automations.runItems, ({ params, request }) =>
    pageOf(request, mockRunItems[Number(params.runId)] ?? [])
  ),
];
