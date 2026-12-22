import type { MediaQueryRecord } from '@app/hooks/useMediaQueries';
import type { ProviderSummary } from '@app/hooks/useProviderSettings';
import type { ProviderTaskAvailability } from '@app/hooks/useProviderTasks';
import { contract } from '@contract/index';
import type { ProviderTaskOptionsAvailability } from '@contract/providers';
import { DataTypes, RuleKeys } from '@contract/schemas';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  mediaQueryRecord,
  provider,
  providerTask,
  providerTaskAvailability,
  providerTaskOption,
  providerTaskOptionsAvailability,
  refreshRecord,
} from '@tests/factories/anyProgram';
import React from 'react';
import { SWRConfig } from 'swr';
import { describe, expect, it, vi } from 'vitest';
import { mockProcedure } from '../../../../tests/mocks/contract';
import { server } from '../../../../tests/mocks/server';
import AutomationBuilder from '../index';

// Real hooks run against MSW so the test exercises the fetch + the join of
// instance-keyed task availability with provider settings — the derivation
// the builder now depends on.
const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(SWRConfig, { value: { provider: () => new Map() } }, children);

function makeProvider(overrides: Partial<ProviderSummary> = {}): ProviderSummary {
  return provider({ id: 1, type: 'RADARR', name: 'Radarr Main', ...overrides });
}

function mockApi(
  providers: ProviderSummary[],
  availability: ProviderTaskAvailability[],
  taskOptions: Record<string, ProviderTaskOptionsAvailability[]> = {}
): void {
  server.use(
    mockProcedure(contract.providers.list, () => providers),
    mockProcedure(contract.providers.tasks, () => availability),
    mockProcedure(
      contract.providers.taskOptions,
      ({ params }) => taskOptions[String(params.route)] ?? []
    )
  );
}

const ENABLED_UNMONITOR = providerTask({ id: 'unmonitorMovie', label: 'Unmonitor movie' });
const DISABLED_DELETE = providerTask({
  id: 'deleteMovieWithFiles',
  label: 'Delete movie + files',
  destructive: true,
  enabled: false,
});
const ENABLED_DELETE = { ...DISABLED_DELETE, enabled: true };

const mockQuery: MediaQueryRecord = mediaQueryRecord({
  id: 1,
  name: 'Old Movies',
  contentType: 'movie',
  filters: [{ ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { max: 2015 } }],
});

function renderBuilder(props: Partial<React.ComponentProps<typeof AutomationBuilder>> = {}) {
  return render(
    <AutomationBuilder
      queries={[mockQuery]}
      onSubmit={vi.fn()}
      onCancel={vi.fn()}
      isSubmitting={false}
      {...props}
    />,
    { wrapper }
  );
}

describe('AutomationBuilder', () => {
  it('renders the New automation heading', () => {
    mockApi(
      [makeProvider()],
      [providerTaskAvailability({ providerId: 1, type: 'RADARR', tasks: [ENABLED_UNMONITOR] })]
    );
    renderBuilder();
    expect(screen.getByText('New automation')).toBeInTheDocument();
  });

  it('calls onCancel when Cancel is clicked', async () => {
    mockApi(
      [makeProvider()],
      [providerTaskAvailability({ providerId: 1, type: 'RADARR', tasks: [ENABLED_UNMONITOR] })]
    );
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderBuilder({ onCancel });
    await user.click(screen.getAllByRole('button', { name: /cancel/i })[0]);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('offers only enabled tasks, hiding ones disabled on the instance', async () => {
    mockApi(
      [makeProvider()],
      [
        providerTaskAvailability({
          providerId: 1,
          type: 'RADARR',
          tasks: [ENABLED_UNMONITOR, DISABLED_DELETE],
        }),
      ]
    );
    renderBuilder();
    expect(await screen.findByRole('radio', { name: /unmonitor movie/i })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /delete movie \+ files/i })).not.toBeInTheDocument();
  });

  it('groups tasks per instance — two instances of the same type appear separately', async () => {
    mockApi(
      [makeProvider({ id: 1, name: 'Radarr 4K' }), makeProvider({ id: 2, name: 'Radarr 1080p' })],
      [
        providerTaskAvailability({ providerId: 1, type: 'RADARR', tasks: [ENABLED_UNMONITOR] }),
        providerTaskAvailability({ providerId: 2, type: 'RADARR', tasks: [ENABLED_UNMONITOR] }),
      ]
    );
    renderBuilder();
    expect(await screen.findByText('Radarr 4K')).toBeInTheDocument();
    expect(screen.getByText('Radarr 1080p')).toBeInTheDocument();
    expect(screen.getAllByRole('radio', { name: /unmonitor movie/i })).toHaveLength(2);
  });

  it("heads each instance's tasks with its name and its type's display name, not the type code", async () => {
    mockApi(
      [makeProvider({ id: 1, name: 'Home' })],
      [providerTaskAvailability({ providerId: 1, type: 'RADARR', tasks: [ENABLED_UNMONITOR] })]
    );
    renderBuilder();
    expect(await screen.findByText('Home')).toBeInTheDocument();
    expect(await screen.findByText('Radarr')).toBeInTheDocument();
    expect(screen.queryByText('RADARR')).not.toBeInTheDocument();
  });

  it('does not offer tasks for an inactive provider instance', async () => {
    mockApi(
      [makeProvider({ isActive: false })],
      [providerTaskAvailability({ providerId: 1, type: 'RADARR', tasks: [ENABLED_UNMONITOR] })]
    );
    renderBuilder();
    expect(await screen.findByText(/no tasks are enabled yet/i)).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /unmonitor movie/i })).not.toBeInTheDocument();
  });

  it('marks an enabled destructive task with a warning', async () => {
    mockApi(
      [makeProvider()],
      [providerTaskAvailability({ providerId: 1, type: 'RADARR', tasks: [ENABLED_DELETE] })]
    );
    renderBuilder();
    expect(
      await screen.findByRole('radio', { name: /delete movie \+ files/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Destructive action')).toBeInTheDocument();
  });

  it('shows the empty state with a Providers link when no enabled tasks exist', async () => {
    mockApi(
      [makeProvider()],
      [providerTaskAvailability({ providerId: 1, type: 'RADARR', tasks: [DISABLED_DELETE] })]
    );
    renderBuilder();
    expect(await screen.findByText(/no tasks are enabled yet/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /providers/i })).toHaveAttribute('href', '/settings');
  });

  it('calls onSubmit with the selected instance providerId and taskId', async () => {
    mockApi(
      [makeProvider()],
      [providerTaskAvailability({ providerId: 1, type: 'RADARR', tasks: [ENABLED_UNMONITOR] })]
    );
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderBuilder({ onSubmit });

    await user.type(screen.getByLabelText('Name'), 'My Automation');
    await user.click(await screen.findByRole('radio', { name: /unmonitor movie/i }));
    await user.click(screen.getByRole('button', { name: /create automation/i }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'My Automation',
        queries: expect.arrayContaining([expect.objectContaining({ queryId: 1, role: 'include' })]),
        taskId: 'unmonitorMovie',
        providerId: 1,
      })
    );
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('queryId');
  });

  it('renders a dropdown for a select-parameter task and includes taskParameter in onSubmit', async () => {
    const CHANGE_QUALITY_PROFILE = providerTask({
      id: 'changeQualityProfile',
      label: 'Change quality profile',
      parameter: { type: 'select', label: 'Quality profile', optionsRoute: 'quality-profiles' },
    });
    mockApi(
      [makeProvider()],
      [
        providerTaskAvailability({
          providerId: 1,
          type: 'RADARR',
          tasks: [CHANGE_QUALITY_PROFILE],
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
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderBuilder({ onSubmit });

    await user.type(screen.getByLabelText('Name'), 'My Automation');
    await user.click(await screen.findByRole('radio', { name: /change quality profile/i }));

    const select = await screen.findByLabelText('Quality profile');
    await user.selectOptions(select, '2');
    await user.click(screen.getByRole('button', { name: /create automation/i }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ taskParameter: '2' }));
  });

  it('disables submit for a parameterized task until a value is chosen', async () => {
    const CHANGE_QUALITY_PROFILE = providerTask({
      id: 'changeQualityProfile',
      label: 'Change quality profile',
      parameter: { type: 'select', label: 'Quality profile', optionsRoute: 'quality-profiles' },
    });
    mockApi(
      [makeProvider()],
      [
        providerTaskAvailability({
          providerId: 1,
          type: 'RADARR',
          tasks: [CHANGE_QUALITY_PROFILE],
        }),
      ],
      {
        'quality-profiles': [
          providerTaskOptionsAvailability({
            providerId: 1,
            type: 'RADARR',
            options: [providerTaskOption({ id: '1', label: 'HD-1080p' })],
          }),
        ],
      }
    );
    const user = userEvent.setup();
    renderBuilder();

    await user.type(screen.getByLabelText('Name'), 'My Automation');
    await user.click(await screen.findByRole('radio', { name: /change quality profile/i }));

    expect(screen.getByRole('button', { name: /create automation/i })).toBeDisabled();
  });

  it('saves a destructive automation without a count or confirmation', async () => {
    mockApi(
      [makeProvider()],
      [providerTaskAvailability({ providerId: 1, type: 'RADARR', tasks: [ENABLED_DELETE] })]
    );
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderBuilder({ onSubmit });

    await user.type(screen.getByLabelText('Name'), 'Purge');
    await user.click(await screen.findByRole('radio', { name: /delete movie \+ files/i }));

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByText(/affect/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /create automation/i }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: 'deleteMovieWithFiles' })
    );
  });

  describe('collection choices', () => {
    const ADD_TO_COLLECTION = providerTask({
      id: 'addToCollection',
      label: 'Add to collection',
      parameter: { type: 'select', label: 'Collection', optionsRoute: 'collections' },
    });

    async function chooseCollectionTask(answer: ProviderTaskOptionsAvailability[]) {
      mockApi(
        [makeProvider({ id: 1, type: 'JELLYFIN', name: 'My Jellyfin' })],
        [providerTaskAvailability({ providerId: 1, type: 'JELLYFIN', tasks: [ADD_TO_COLLECTION] })],
        { collections: answer }
      );
      renderBuilder();
      const user = userEvent.setup();
      await user.type(screen.getByLabelText('Name'), 'My Automation');
      await user.click(await screen.findByRole('radio', { name: /add to collection/i }));
      return screen.findByLabelText('Collection');
    }

    function answerFor(
      options: Array<{ id: string; label: string }>,
      record: ReturnType<typeof refreshRecord>
    ): ProviderTaskOptionsAvailability[] {
      return [
        providerTaskOptionsAvailability({
          providerId: 1,
          type: 'JELLYFIN',
          options: options.map((option) => providerTaskOption(option)),
          record,
        }),
      ];
    }

    const LISTS = { providerId: 1, provider: 'My Jellyfin', kind: 'lists' } as const;

    it('says the provider has none to choose when its list is read and empty', async () => {
      const select = await chooseCollectionTask(
        answerFor([], refreshRecord({ ...LISTS, refreshedAt: 1_794_816_000 }))
      );

      expect(select).toHaveAccessibleDescription(
        "My Jellyfin has no collection to choose. Add one there, and it's offered here after the next Catalog refresh."
      );
    });

    it('says the choices are not read yet, not that there are none', async () => {
      const select = await chooseCollectionTask(
        answerFor([], refreshRecord({ ...LISTS, refreshedAt: null }))
      );

      expect(
        await screen.findByText("Not refreshed yet · My Jellyfin's lists not refreshed yet")
      ).toBeInTheDocument();
      expect(select).not.toHaveAccessibleDescription();
    });

    it('says the choices could not be read, not that there are none', async () => {
      const select = await chooseCollectionTask(
        answerFor([], refreshRecord({ ...LISTS, refreshedAt: null, failedAt: 1_794_816_001 }))
      );

      expect(
        await screen.findByText("Not refreshed yet · My Jellyfin's lists failed to refresh")
      ).toBeInTheDocument();
      expect(select).not.toHaveAccessibleDescription();
    });

    it('offers the last choices read when the latest read failed', async () => {
      const select = await chooseCollectionTask(
        answerFor(
          [{ id: 'c1', label: 'Marvel' }],
          refreshRecord({ ...LISTS, refreshedAt: 1_794_816_000, failedAt: 1_794_816_001 })
        )
      );

      expect(await screen.findByRole('option', { name: 'Marvel' })).toBeInTheDocument();
      expect(
        screen.getByText(/^As of .* · My Jellyfin's lists failed to refresh$/)
      ).toBeInTheDocument();
      expect(select).not.toHaveAccessibleDescription();
    });

    it('says nothing about the choices before they are known', async () => {
      const select = await chooseCollectionTask([]);

      expect(select).toBeInTheDocument();
      expect(select).not.toHaveAccessibleDescription();
      expect(screen.queryByText(/My Jellyfin's lists/)).not.toBeInTheDocument();
    });
  });
});
