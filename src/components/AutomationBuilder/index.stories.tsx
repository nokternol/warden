import type { MediaQueryRecord } from '@app/hooks/useMediaQueries';
import type { ProviderSummary } from '@app/hooks/useProviderSettings';
import type { ProviderTaskAvailability } from '@app/hooks/useProviderTasks';
import { api } from '@app/lib/api/client';
import { apiKey } from '@app/lib/api/useApi';
import type { ProviderTaskOptionsAvailability, TaskOptionsRoute } from '@contract/providers';
import { DataTypes, RuleKeys } from '@contract/schemas';
import type { Story } from '@ladle/react';
import {
  mediaQueryRecord,
  provider,
  providerTask,
  providerTaskAvailability,
  providerTaskOption,
  providerTaskOptionsAvailability,
  refreshRecord,
} from '@tests/factories/anyProgram';
import { SWRConfig, unstable_serialize } from 'swr';
import AutomationBuilder from './index';

// Stories drive the real hooks from a preloaded SWR cache (no network), keyed
// exactly as `useApi` keys the procedures the hooks call, so each state is
// deterministic for the visual pass.
function makeProvider(overrides: Partial<ProviderSummary> = {}): ProviderSummary {
  return provider({ id: 1, type: 'RADARR', name: 'Radarr Main', ...overrides });
}

const queries = (): MediaQueryRecord[] => [
  mediaQueryRecord({
    id: 1,
    name: 'Old Movies',
    contentType: 'movie',
    filters: [{ ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { max: 2015 } }],
  }),
];

function withData(
  providers: ProviderSummary[],
  availability: ProviderTaskAvailability[],
  taskOptions: Partial<Record<TaskOptionsRoute, ProviderTaskOptionsAvailability[]>> = {}
): React.ReactNode {
  const optionsFallback = Object.fromEntries(
    Object.entries(taskOptions).map(([route, data]) => [
      unstable_serialize(apiKey(api.providers.taskOptions, { route: route as TaskOptionsRoute })),
      data,
    ])
  );
  return (
    <SWRConfig
      value={{
        provider: () => new Map(),
        fallback: {
          [unstable_serialize(apiKey(api.providers.list, undefined))]: providers,
          [unstable_serialize(apiKey(api.providers.tasks, undefined))]: availability,
          ...optionsFallback,
        },
        revalidateOnMount: false,
        shouldRetryOnError: false,
        revalidateOnFocus: false,
        revalidateIfStale: false,
      }}
    >
      <div className="max-w-2xl p-6">
        <AutomationBuilder
          queries={queries()}
          onSubmit={() => {}}
          onCancel={() => {}}
          isSubmitting={false}
        />
      </div>
    </SWRConfig>
  );
}

export const Populated: Story = () =>
  withData(
    [
      makeProvider({ id: 1, name: 'Radarr Main' }),
      makeProvider({ id: 2, type: 'SONARR', name: 'Sonarr Main' }),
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
  );

/**
 * "Delete movie + files" is marked Destructive; choosing it asks nothing more before saving. Its
 * providers and tasks are the `builderDestructiveTask` set in `tests/mocks/stories.ts`.
 */
export const DestructiveTask: Story = () => (
  <SWRConfig value={{ provider: () => new Map() }}>
    <div className="max-w-2xl p-6">
      <AutomationBuilder
        queries={queries()}
        onSubmit={() => {}}
        onCancel={() => {}}
        isSubmitting={false}
      />
    </div>
  </SWRConfig>
);
DestructiveTask.meta = { mocks: 'builderDestructiveTask' };

export const MultipleInstances: Story = () =>
  withData(
    [makeProvider({ id: 1, name: 'Radarr 4K' }), makeProvider({ id: 2, name: 'Radarr 1080p' })],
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
  );

export const ParameterizedTask: Story = () =>
  withData(
    [makeProvider({ id: 1, name: 'Radarr Main' })],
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
        }),
      ],
    }
  );

export const Empty: Story = () =>
  withData(
    [makeProvider()],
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
  );

const ADD_TO_COLLECTION = providerTask({
  id: 'addToCollection',
  label: 'Add to collection',
  parameter: { type: 'select', label: 'Collection', optionsRoute: 'collections' },
});

const JELLYFIN_LISTS = { providerId: 1, provider: 'My Jellyfin', kind: 'lists' } as const;

function collectionStory(
  options: Array<{ id: string; label: string }>,
  record: ReturnType<typeof refreshRecord>
): React.ReactNode {
  return withData(
    [makeProvider({ id: 1, type: 'JELLYFIN', name: 'My Jellyfin' })],
    [providerTaskAvailability({ providerId: 1, type: 'JELLYFIN', tasks: [ADD_TO_COLLECTION] })],
    {
      collections: [
        providerTaskOptionsAvailability({
          providerId: 1,
          type: 'JELLYFIN',
          options: options.map((option) => providerTaskOption(option)),
          record,
        }),
      ],
    }
  );
}

export const CollectionTask: Story = () =>
  collectionStory(
    [{ id: 'c1', label: 'Marvel' }],
    refreshRecord({ ...JELLYFIN_LISTS, refreshedAt: 1_794_816_000 })
  );

export const NoCollections: Story = () =>
  collectionStory([], refreshRecord({ ...JELLYFIN_LISTS, refreshedAt: 1_794_816_000 }));

export const CollectionsNotReadYet: Story = () =>
  collectionStory([], refreshRecord({ ...JELLYFIN_LISTS, refreshedAt: null }));

export const CollectionsFailedToRefresh: Story = () =>
  collectionStory(
    [{ id: 'c1', label: 'Marvel' }],
    refreshRecord({
      ...JELLYFIN_LISTS,
      refreshedAt: 1_794_816_000,
      failedAt: 1_794_816_001,
      error: 'My Jellyfin answered with an error (500)',
    })
  );
