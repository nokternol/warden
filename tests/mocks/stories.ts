import type { AutomationReadiness } from '@contract/automations';
import { contract } from '@contract/index';
import type { ManagedMovie, ManagedSeries } from '@contract/media';
import {
  automationReadiness,
  managedMovie,
  managedSeries,
  provider,
  providerTask,
  providerTaskAvailability,
  refreshRecord,
  ruleDescriptor,
} from '@tests/factories/anyProgram';
import { delay, type RequestHandler } from 'msw';
import { worker } from './browser';
import { mockProcedure } from './contract';
import { browseMovies, browseSeries } from './handlers/media';

/** `count` titles with no artwork, so only page requests reach the network. */
function library<T>(count: number, title: (i: number) => T): T[] {
  return Array.from({ length: count }, (_, i) => title(i));
}

const LARGE_MOVIES = library<ManagedMovie>(2000, (i) =>
  managedMovie({
    id: i + 1,
    title: `Movie ${i + 1}`,
    year: 1950 + (i % 75),
    sourceProviderIds: [1],
  })
);

const LARGE_SERIES = library<ManagedSeries>(1500, (i) =>
  managedSeries({
    id: i + 1,
    title: `Series ${i + 1}`,
    year: 1950 + (i % 75),
    status: 'ended',
    sourceProviderIds: [2],
  })
);

/** Each page answers after a short wait, as a real library copy does. */
const PAGE_WAIT_MS = 300;

/** Radarr instance 1 offers one destructive task. */
const destructiveRadarrTask = mockProcedure(contract.providers.tasks, () => [
  providerTaskAvailability({
    providerId: 1,
    type: 'RADARR',
    tasks: [
      providerTask({
        id: 'deleteMovieWithFiles',
        label: 'Delete movie + files',
        destructive: true,
      }),
    ],
  }),
]);

/** The served rules offer one movie collection rule, so a saved query on it can open in Media. */
const collectionRules = mockProcedure(contract.media.rules, () => [
  ruleDescriptor({
    key: 'collectionName',
    label: 'Collection',
    dataType: 'string-list',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    options: [
      {
        value: 'Crouching Tiger, Hidden Dragon Collection',
        label: 'Crouching Tiger, Hidden Dragon Collection',
      },
      { value: 'Star Wars Collection', label: 'Star Wars Collection' },
    ],
  }),
]);

/**
 * API answers a Ladle story needs beyond the shared handlers, by name. A story asks for a set by
 * setting `meta = { mocks: '<name>' }`; Ladle's global provider (`.ladle/components.tsx`) applies it
 * before the story renders. A story imports only `@tests/factories/*` from `tests/`, so it names
 * its mocks rather than importing them.
 */
const storyMocks: Record<string, RequestHandler[]> = {
  /** Movie rules offering both collections, so a query holding them can open in Media. */
  collectionRules: [collectionRules],
  /** 2,000 movies and 1,500 series, each page answering after a short wait. */
  largeLibrary: [
    mockProcedure(contract.media.browse.movie, async ({ request }) => {
      await delay(PAGE_WAIT_MS);
      return browseMovies(LARGE_MOVIES, request);
    }),
    mockProcedure(contract.media.browse.series, async ({ request }) => {
      await delay(PAGE_WAIT_MS);
      return browseSeries(LARGE_SERIES, request);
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
      provider({
        id: 1,
        type: 'RADARR',
        name: 'Radarr Main',
        url: 'http://localhost:7878/api/v3',
        apiKey: '***',
      }),
    ]),
    mockProcedure(contract.providers.tasks, () => [
      providerTaskAvailability({
        providerId: 1,
        type: 'RADARR',
        tasks: [
          providerTask({ id: 'unmonitorMovie', label: 'Unmonitor movie' }),
          providerTask({
            id: 'deleteMovieWithFiles',
            label: 'Delete movie + files',
            destructive: true,
          }),
        ],
      }),
    ]),
  ],
};

function readiness(count: number): AutomationReadiness {
  return automationReadiness({
    count,
    records: [
      refreshRecord({ providerId: 1, provider: 'Radarr', refreshedAt: 1_794_816_000 }),
      refreshRecord({
        providerId: 2,
        provider: 'Radarr 4K',
        refreshedAt: 1_794_800_000,
        failedAt: 1_794_816_000,
        error: 'Timed out',
      }),
    ],
  });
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
