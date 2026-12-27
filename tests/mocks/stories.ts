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
  providerTaskOption,
  providerTaskOptionsAvailability,
  refreshRecord,
  ruleDescriptor,
  runItem,
} from '@tests/factories/anyProgram';
import { delay, type RequestHandler } from 'msw';
import { worker } from './browser';
import { mockProcedure, mockProcedureFailure } from './contract';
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

/** The answers an automation builder story needs: its providers, their tasks and, where it has choices, those by route. */
function builderSet(
  providers: Array<ReturnType<typeof provider>>,
  availability: Array<ReturnType<typeof providerTaskAvailability>>,
  taskOptions: Record<string, Array<ReturnType<typeof providerTaskOptionsAvailability>>> = {}
): RequestHandler[] {
  return [
    mockProcedure(contract.providers.list, () => providers),
    mockProcedure(contract.providers.tasks, () => availability),
    ...(Object.keys(taskOptions).length > 0
      ? [
          mockProcedure(
            contract.providers.taskOptions,
            ({ params }) => taskOptions[String(params.route)] ?? []
          ),
        ]
      : []),
  ];
}

/**
 * API answers a Ladle story needs beyond the shared handlers, by name. A story asks for a set by
 * setting `meta = { mocks: '<name>' }`; Ladle's global provider (`.ladle/components.tsx`) applies it
 * before the story renders. A story imports only `@tests/factories/*` from `tests/`, so it names
 * its mocks rather than importing them.
 */
const storyMocks: Record<string, RequestHandler[]> = {
  /** A theme whose evidence cannot be loaded: the row says so and offers a retry. */
  additionEvidenceFailed: [mockProcedureFailure(contract.additions.theme, 503)],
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
  /** Two instances: Radarr with two tasks and Sonarr with one. */
  builderPopulated: builderSet(
    [
      provider({ id: 1, type: 'RADARR', name: 'Radarr Main' }),
      provider({ id: 2, type: 'SONARR', name: 'Sonarr Main' }),
    ],
    [
      providerTaskAvailability({
        providerId: 1,
        type: 'RADARR',
        tasks: [
          providerTask({ id: 'unmonitorMovie', label: 'Unmonitor movie' }),
          providerTask({ id: 'triggerSearch', label: 'Trigger download search' }),
          providerTask({
            id: 'deleteMovieWithFiles',
            label: 'Delete movie + files',
            destructive: true,
          }),
        ],
      }),
      providerTaskAvailability({
        providerId: 2,
        type: 'SONARR',
        tasks: [providerTask({ id: 'unmonitorSeries', label: 'Unmonitor series' })],
      }),
    ]
  ),
  /** Two Radarr instances, one offering a non-destructive task and the other a destructive one. */
  builderMultipleInstances: builderSet(
    [
      provider({ id: 1, type: 'RADARR', name: 'Radarr 4K' }),
      provider({ id: 2, type: 'RADARR', name: 'Radarr 1080p' }),
    ],
    [
      providerTaskAvailability({
        providerId: 1,
        type: 'RADARR',
        tasks: [providerTask({ id: 'unmonitorMovie', label: 'Unmonitor movie' })],
      }),
      providerTaskAvailability({
        providerId: 2,
        type: 'RADARR',
        tasks: [
          providerTask({
            id: 'deleteMovieWithFiles',
            label: 'Delete movie + files',
            destructive: true,
          }),
        ],
      }),
    ]
  ),
  /** Radarr offers a task that takes a quality profile, and the profiles it last refreshed. */
  builderParameterizedTask: builderSet(
    [provider({ id: 1, type: 'RADARR', name: 'Radarr Main' })],
    [
      providerTaskAvailability({
        providerId: 1,
        type: 'RADARR',
        tasks: [
          providerTask({
            id: 'changeQualityProfile',
            label: 'Change quality profile',
            parameter: {
              type: 'select',
              label: 'Quality profile',
              optionsRoute: 'quality-profiles',
            },
          }),
        ],
      }),
    ],
    {
      'quality-profiles': [
        providerTaskOptionsAvailability({
          providerId: 1,
          type: 'RADARR',
          options: [
            providerTaskOption({ id: '1', label: 'HD-1080p' }),
            providerTaskOption({ id: '2', label: 'Any' }),
          ],
          record: refreshRecord({
            providerId: 1,
            provider: 'Radarr Main',
            kind: 'lists',
            refreshedAt: 1_794_816_000,
          }),
        }),
      ],
    }
  ),
  /** Radarr offers only a disabled destructive task, so the builder has nothing to offer. */
  builderEmpty: builderSet(
    [provider({ id: 1, type: 'RADARR', name: 'Radarr Main' })],
    [
      providerTaskAvailability({
        providerId: 1,
        type: 'RADARR',
        tasks: [
          providerTask({
            id: 'deleteMovieWithFiles',
            label: 'Delete movie + files',
            destructive: true,
            enabled: false,
          }),
        ],
      }),
    ]
  ),
  /** A Jellyfin instance offers the collection task, with the collection choices its record says how current. */
  builderCollectionTask: collectionSet([{ id: 'c1', label: 'Marvel' }], {
    refreshedAt: 1_794_816_000,
  }),
  /** A Jellyfin instance whose collections were read and none exist. */
  builderNoCollections: collectionSet([], { refreshedAt: 1_794_816_000 }),
  /** A Jellyfin instance whose collections have never been read. */
  builderCollectionsNotReadYet: collectionSet([], { refreshedAt: null }),
  /** A Jellyfin instance whose latest read failed after its last good one. */
  builderCollectionsFailedToRefresh: collectionSet([{ id: 'c1', label: 'Marvel' }], {
    refreshedAt: 1_794_816_000,
    failedAt: 1_794_816_001,
    error: 'My Jellyfin answered with an error (500)',
  }),
  /** One Radarr instance offering a non-destructive task and a destructive one. */
  /** A failed run of three titles: one done, one not done, one not confirmed. */
  failedRunOutcomes: [
    mockProcedure(contract.automations.runItems, () => ({
      data: [
        runItem({ id: 21, mediaItemId: 21, title: 'Alien', year: 1979, outcome: 'done' }),
        runItem({ id: 22, mediaItemId: 22, title: 'Brazil', year: 1985, outcome: 'notDone' }),
        runItem({
          id: 23,
          mediaItemId: 23,
          title: 'Collateral',
          year: 2004,
          outcome: 'unconfirmed',
        }),
      ],
      total: 3,
    })),
  ],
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

/** A Jellyfin instance offering the collection task, with the choices and the record for them. */
function collectionSet(
  options: Array<{ id: string; label: string }>,
  record: { refreshedAt: number | null; failedAt?: number | null; error?: string | null }
): RequestHandler[] {
  return builderSet(
    [provider({ id: 1, type: 'JELLYFIN', name: 'My Jellyfin' })],
    [
      providerTaskAvailability({
        providerId: 1,
        type: 'JELLYFIN',
        tasks: [
          providerTask({
            id: 'addToCollection',
            label: 'Add to collection',
            parameter: { type: 'select', label: 'Collection', optionsRoute: 'collections' },
          }),
        ],
      }),
    ],
    {
      collections: [
        providerTaskOptionsAvailability({
          providerId: 1,
          type: 'JELLYFIN',
          options: options.map((option) => providerTaskOption(option)),
          record: refreshRecord({
            providerId: 1,
            provider: 'My Jellyfin',
            kind: 'lists',
            ...record,
          }),
        }),
      ],
    }
  );
}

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
