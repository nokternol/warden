import { contract } from '@contract/index';
import type { AutomationDto, AutomationStatus, MediaQueryRecord } from '@contract/schemas';
import {
  automation,
  automationMatch,
  automationMatches,
  automationReadiness,
  mediaQueryRecord,
  refreshRecord,
} from '@tests/factories/anyProgram';
import { mockProcedure } from '../contract';

export const MOCK_AUTOMATIONS: AutomationDto[] = [
  automation({
    id: 1,
    name: 'Nightly cleanup',
    query: { id: 1, name: 'Unwatched movies', contentType: 'movie' },
    queries: [{ queryId: 1, role: 'include', sortOrder: 0 }],
    provider: { id: 1, name: 'Radarr Main', type: 'RADARR' },
    schedule: '0 2 * * *',
    lastRun: { at: '2026-06-03T02:00:00Z', itemCount: 3, status: 'success' },
    nextRun: '2026-06-04T02:00:00Z',
  }),
  automation({
    id: 2,
    name: 'Weekly report',
    query: { id: 2, name: 'All series', contentType: 'series' },
    queries: [{ queryId: 2, role: 'include', sortOrder: 0 }],
    provider: { id: 1, name: 'Radarr Main', type: 'RADARR' },
    schedule: '0 2 * * 0',
    lastRun: { at: '2026-06-01T02:00:00Z', itemCount: 0, status: 'error', error: 'Timeout' },
    nextRun: '2026-06-08T02:00:00Z',
  }),
];

/** The titles the default check's count of 3 stands for. */
const MOCK_MATCHES = [
  automationMatch({ mediaItemId: 11, title: 'Alien', year: 1979 }),
  automationMatch({ mediaItemId: 12, title: 'Brazil', year: 1985 }),
  automationMatch({ mediaItemId: 13, title: 'Heat', year: 1995 }),
];

const MOCK_READINESS = automationReadiness({ count: 3, contentType: 'movie' });

const MOCK_MATCHES_PAGE = automationMatches({
  data: MOCK_MATCHES,
  total: MOCK_MATCHES.length,
  records: [refreshRecord({ providerId: 1, provider: 'Radarr', kind: 'catalog' })],
});

export const automationsHandlers = [
  mockProcedure(contract.automations.list, () => MOCK_AUTOMATIONS),

  mockProcedure(contract.automations.create, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return automation({
      id: 99,
      name: String(body.name),
      query: { id: Number(body.queryId), name: 'Query', contentType: 'movie' },
      queries: [{ queryId: Number(body.queryId), role: 'include', sortOrder: 0 }],
      provider: { id: Number(body.providerId), name: 'Radarr Main', type: 'RADARR' },
      taskId: String(body.taskId),
      schedule: String(body.schedule),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }),

  mockProcedure(contract.automations.updateStatus, async ({ params, request }) => {
    const body = (await request.json()) as { status: AutomationStatus };
    const base = MOCK_AUTOMATIONS.find((a) => a.id === Number(params.id)) ?? MOCK_AUTOMATIONS[0];
    return { ...base, status: body.status };
  }),

  mockProcedure(contract.automations.delete, () => null),

  mockProcedure(contract.automations.run, () => null),
  mockProcedure(contract.automations.readiness, () => MOCK_READINESS),
  mockProcedure(contract.automations.matches, () => MOCK_MATCHES_PAGE),
];

export const MOCK_MEDIA_QUERIES: MediaQueryRecord[] = [
  mediaQueryRecord({ id: 1, name: 'Unwatched movies', contentType: 'movie' }),
  mediaQueryRecord({ id: 2, name: 'All series', contentType: 'series' }),
];

export const mediaQueriesHandlers = [
  mockProcedure(contract.mediaQueries.list, () => MOCK_MEDIA_QUERIES),

  mockProcedure(contract.mediaQueries.create, async ({ request }) => {
    const body = (await request.json()) as Pick<
      MediaQueryRecord,
      'name' | 'contentType' | 'filters'
    >;
    return mediaQueryRecord({
      id: 99,
      name: body.name,
      contentType: body.contentType,
      filters: body.filters ?? [],
      createdAt: new Date().toISOString(),
    });
  }),

  mockProcedure(contract.mediaQueries.delete, () => null),

  mockProcedure(contract.mediaQueries.preview, ({ params }) => {
    const count = Number(params.id) === 1 ? 42 : 14;
    return { count, records: [] };
  }),
];
