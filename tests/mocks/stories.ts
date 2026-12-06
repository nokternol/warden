import type { AutomationReadiness } from '@contract/automations';
import { contract } from '@contract/index';
import type { RequestHandler } from 'msw';
import { worker } from './browser';
import { mockProcedure } from './contract';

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
