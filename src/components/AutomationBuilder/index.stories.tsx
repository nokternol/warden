import type { MediaQueryRecord } from '@app/hooks/useMediaQueries';
import type { ProviderSummary } from '@app/hooks/useProviderSettings';
import type { ProviderTaskAvailability } from '@app/hooks/useProviderTasks';
import { api } from '@app/lib/api/client';
import { apiKey } from '@app/lib/api/useApi';
import type { ProviderTaskOptionsAvailability, TaskOptionsRoute } from '@contract/providers';
import { DataTypes, RuleKeys } from '@contract/schemas';
import type { Story } from '@ladle/react';
import { SWRConfig, unstable_serialize } from 'swr';
import AutomationBuilder from './index';

// Stories drive the real hooks from a preloaded SWR cache (no network), keyed
// exactly as `useApi` keys the procedures the hooks call, so each state is
// deterministic for the visual pass.
function makeProvider(overrides: Partial<ProviderSummary> = {}): ProviderSummary {
  return {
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
    ...overrides,
  };
}

const queries: MediaQueryRecord[] = [
  {
    id: 1,
    name: 'Old Movies',
    contentType: 'movie',
    filters: [{ ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { max: 2015 } }],
    health: {
      findings: [],
      queryList: 'clear',
    },
    createdAt: '2024-01-01T00:00:00Z',
  },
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
          queries={queries}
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
      {
        providerId: 1,
        type: 'RADARR',
        tasks: [
          { id: 'unmonitorMovie', label: 'Unmonitor movie', destructive: false, enabled: true },
          {
            id: 'triggerSearch',
            label: 'Trigger download search',
            destructive: false,
            enabled: true,
          },
          {
            id: 'deleteMovieWithFiles',
            label: 'Delete movie + files',
            destructive: true,
            enabled: true,
          },
        ],
      },
      {
        providerId: 2,
        type: 'SONARR',
        tasks: [
          { id: 'unmonitorSeries', label: 'Unmonitor series', destructive: false, enabled: true },
        ],
      },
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
        queries={queries}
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
      {
        providerId: 1,
        type: 'RADARR',
        tasks: [
          { id: 'unmonitorMovie', label: 'Unmonitor movie', destructive: false, enabled: true },
        ],
      },
      {
        providerId: 2,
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
    ]
  );

export const ParameterizedTask: Story = () =>
  withData(
    [makeProvider({ id: 1, name: 'Radarr Main' })],
    [
      {
        providerId: 1,
        type: 'RADARR',
        tasks: [
          {
            id: 'changeQualityProfile',
            label: 'Change quality profile',
            destructive: false,
            enabled: true,
            parameter: {
              type: 'select',
              label: 'Quality profile',
              optionsRoute: 'quality-profiles',
            },
          },
        ],
      },
    ],
    {
      'quality-profiles': [
        {
          providerId: 1,
          type: 'RADARR',
          options: [
            { id: '1', label: 'HD-1080p' },
            { id: '2', label: 'Any' },
          ],
        },
      ],
    }
  );

export const Empty: Story = () =>
  withData(
    [makeProvider()],
    [
      {
        providerId: 1,
        type: 'RADARR',
        tasks: [
          {
            id: 'deleteMovieWithFiles',
            label: 'Delete movie + files',
            destructive: true,
            enabled: false,
          },
        ],
      },
    ]
  );
