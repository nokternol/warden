import type { AutomationReadiness } from '@contract/automations';
import { contract } from '@contract/index';
import type { ManagedMovie, ManagedSeries } from '@contract/media';
import { type RequestHandler, delay } from 'msw';
import { worker } from './browser';
import { mockProcedure } from './contract';
import { browsePage } from './handlers/media';

/** `count` titles with no artwork, so only page requests reach the network. */
function library<T>(count: number, title: (i: number) => T): T[] {
  return Array.from({ length: count }, (_, i) => title(i));
}

const LARGE_MOVIES = library<ManagedMovie>(2000, (i) => ({
  id: i + 1,
  title: `Movie ${i + 1}`,
  year: 1950 + (i % 75),
  hasFile: true,
  monitored: true,
  tmdbId: 1000 + i,
  images: [],
  sourceCount: 1,
  sourceProviderIds: [1],
}));

const LARGE_SERIES = library<ManagedSeries>(1500, (i) => ({
  id: i + 1,
  title: `Series ${i + 1}`,
  year: 1950 + (i % 75),
  status: 'ended',
  monitored: true,
  tvdbId: 80000 + i,
  images: [],
  sourceCount: 1,
  sourceProviderIds: [2],
}));

/** Each page answers after a short wait, as a real library copy does. */
const PAGE_WAIT_MS = 300;

/** Radarr instance 1 offers one destructive task. */
const destructiveRadarrTask = mockProcedure(contract.providers.tasks, () => [
  {
    providerId: 1,
    type: 'RADARR',
    tasks: [
      {
        id: 'deleteMovieWithFiles',
        label: 'Delete movie + files',
        destructive: true,
        enabled: true,
      },
    ],
  },
]);

/**
 * API answers a Ladle story needs beyond the shared handlers, by name. A story asks for a set by
 * setting `meta = { mocks: '<name>' }`; Ladle's global provider (`.ladle/components.tsx`) applies it
 * before the story renders. Stories live under `src/`, which the Next build type-checks without
 * `tests/`, so a story names its mocks rather than importing them.
 */
const storyMocks: Record<string, RequestHandler[]> = {
  /** 2,000 movies and 1,500 series, each page answering after a short wait. */
  largeLibrary: [
    mockProcedure(contract.media.browse.movie, async ({ request }) => {
      await delay(PAGE_WAIT_MS);
      return browsePage(LARGE_MOVIES, request, { min: 1950, max: 2024 });
    }),
    mockProcedure(contract.media.browse.series, async ({ request }) => {
      await delay(PAGE_WAIT_MS);
      return browsePage(LARGE_SERIES, request, { min: 1950, max: 2024 });
    }),
  ],
  /** A destructive Radarr task is offered, so Run Now asks for confirmation. */
  runNowDestructive: [
    destructiveRadarrTask,
    mockProcedure(contract.automations.readiness, () => readiness(214)),
  ],
  /** A destructive Radarr task whose run would act on 30 of the 40 titles its instance holds. */
  largeShare: [
    destructiveRadarrTask,
    mockProcedure(contract.automations.readiness, () => ({
      ...readiness(30),
      largeShare: { of: 40 },
    })),
  ],
  /** The automation's run would act on no titles now. */
  nothingMatches: [mockProcedure(contract.automations.readiness, () => readiness(0))],
  /** The automation's check could not plan its run, so it has no count. */
  countFailed: [
    mockProcedure(contract.automations.readiness, () => ({
      ...readiness(0),
      count: null,
      countError: 'Provider instance 1 does not declare task "deleteMovieWithFiles"',
    })),
  ],
  /** One Radarr instance offering a non-destructive task and a destructive one. */
  builderDestructiveTask: [
    mockProcedure(contract.providers.list, () => [
      {
        id: 1,
        type: 'RADARR',
        name: 'Radarr Main',
        url: 'http://localhost:7878/api/v3',
        address: { scheme: 'http', machine: 'localhost', port: 7878 },
        apiKey: '***',
        settings: null,
        isActive: true,
        lastTest: null,
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
      },
    ]),
    mockProcedure(contract.providers.tasks, () => [
      {
        providerId: 1,
        type: 'RADARR',
        tasks: [
          { id: 'unmonitorMovie', label: 'Unmonitor movie', destructive: false, enabled: true },
          {
            id: 'deleteMovieWithFiles',
            label: 'Delete movie + files',
            destructive: true,
            enabled: true,
          },
        ],
      },
    ]),
  ],
};

function readiness(count: number): AutomationReadiness {
  return {
    needsFix: [],
    problems: [],
    count,
    contentType: 'movie',
    records: [
      {
        providerId: 1,
        provider: 'Radarr',
        kind: 'catalog',
        refreshedAt: 1_794_816_000,
        failedAt: null,
        error: null,
      },
      {
        providerId: 2,
        provider: 'Radarr 4K',
        kind: 'catalog',
        refreshedAt: 1_794_800_000,
        failedAt: 1_794_816_000,
        error: 'Timed out',
      },
    ],
  };
}

/**
 * Puts the browser worker back to the shared handlers, then adds the named story's set, so one
 * story's answers never reach the next. A name with no set is a typo in the story and throws.
 */
export function applyStoryMocks(name: string | undefined): void {
  worker.resetHandlers();
  if (name === undefined) return;
  const handlers = storyMocks[name];
  if (!handlers) throw new Error(`No story mocks named "${name}" in tests/mocks/stories.ts`);
  worker.use(...handlers);
}
