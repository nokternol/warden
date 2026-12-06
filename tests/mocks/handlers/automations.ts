import { contract } from '@contract/index';
import type { AutomationDto, AutomationStatus, MediaQueryRecord } from '@contract/schemas';
import { mockProcedure } from '../contract';

export const MOCK_AUTOMATIONS: AutomationDto[] = [
  {
    id: 1,
    name: 'Nightly cleanup',
    kind: 'user',
    query: { id: 1, name: 'Unwatched movies', contentType: 'movie' },
    queries: [{ queryId: 1, role: 'include', sortOrder: 0 }],
    provider: { id: 1, name: 'Radarr Main', type: 'RADARR' },
    taskId: 'radarr.deleteUnmonitored',
    schedule: '0 2 * * *',
    status: 'active',
    lastRun: { at: '2026-06-03T02:00:00Z', itemCount: 3, status: 'success' },
    nextRun: '2026-06-04T02:00:00Z',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 2,
    name: 'Weekly report',
    kind: 'user',
    query: { id: 2, name: 'All series', contentType: 'series' },
    queries: [{ queryId: 2, role: 'include', sortOrder: 0 }],
    provider: { id: 1, name: 'Radarr Main', type: 'RADARR' },
    taskId: 'radarr.deleteUnmonitored',
    schedule: '0 2 * * 0',
    status: 'active',
    lastRun: { at: '2026-06-01T02:00:00Z', itemCount: 0, status: 'error', error: 'Timeout' },
    nextRun: '2026-06-08T02:00:00Z',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

/** The titles the default check's count of 3 stands for. */
const MOCK_MATCHES = [
  { mediaItemId: 11, title: 'Alien', year: 1979 },
  { mediaItemId: 12, title: 'Brazil', year: 1985 },
  { mediaItemId: 13, title: 'Heat', year: 1995 },
];

export const automationsHandlers = [
  mockProcedure(contract.automations.list, () => MOCK_AUTOMATIONS),

  mockProcedure(contract.automations.create, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    const created: AutomationDto = {
      id: 99,
      name: String(body.name),
      kind: 'user',
      query: { id: Number(body.queryId), name: 'Query', contentType: 'movie' as const },
      queries: [{ queryId: Number(body.queryId), role: 'include', sortOrder: 0 }],
      provider: { id: Number(body.providerId), name: 'Radarr Main', type: 'RADARR' },
      taskId: String(body.taskId),
      schedule: String(body.schedule),
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return created;
  }),

  mockProcedure(contract.automations.updateStatus, async ({ params, request }) => {
    const body = (await request.json()) as { status: AutomationStatus };
    const base = MOCK_AUTOMATIONS.find((a) => a.id === Number(params.id)) ?? MOCK_AUTOMATIONS[0];
    return { ...base, status: body.status };
  }),

  mockProcedure(contract.automations.delete, () => null),

  mockProcedure(contract.automations.run, () => null),
  mockProcedure(contract.automations.readiness, () => ({
    needsFix: [],
    problems: [],
    count: 3,
    contentType: 'movie' as const,
    records: [],
  })),
  mockProcedure(contract.automations.matches, () => ({
    data: MOCK_MATCHES,
    total: MOCK_MATCHES.length,
    records: [
      {
        providerId: 1,
        provider: 'Radarr',
        kind: 'catalog' as const,
        refreshedAt: 1_794_816_000,
        failedAt: null,
        error: null,
      },
    ],
  })),
];

const MOCK_HEALTH = {
  findings: [],
  queryList: 'clear' as const,
};

export const MOCK_MEDIA_QUERIES: MediaQueryRecord[] = [
  {
    id: 1,
    name: 'Unwatched movies',
    contentType: 'movie' as const,
    filters: [],
    health: MOCK_HEALTH,
    createdAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 2,
    name: 'All series',
    contentType: 'series' as const,
    filters: [],
    health: MOCK_HEALTH,
    createdAt: '2026-01-01T00:00:00Z',
  },
];

export const mediaQueriesHandlers = [
  mockProcedure(contract.mediaQueries.list, () => MOCK_MEDIA_QUERIES),

  mockProcedure(contract.mediaQueries.create, async ({ request }) => {
    const body = (await request.json()) as Pick<
      MediaQueryRecord,
      'name' | 'contentType' | 'filters'
    >;
    return {
      id: 99,
      name: body.name,
      contentType: body.contentType,
      filters: body.filters ?? [],
      health: MOCK_HEALTH,
      createdAt: new Date().toISOString(),
    };
  }),

  mockProcedure(contract.mediaQueries.delete, () => null),

  mockProcedure(contract.mediaQueries.preview, ({ params }) => {
    const count = Number(params.id) === 1 ? 42 : 14;
    return { count, records: [] };
  }),
];
