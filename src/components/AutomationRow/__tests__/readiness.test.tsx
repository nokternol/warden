import type { AutomationDto } from '@app/hooks/useAutomations';
import type { AutomationReadiness } from '@contract/automations';
import { contract } from '@contract/index';
import type { ReadinessFinding } from '@contract/readiness';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  automationReadiness,
  automation as buildAutomation,
  providerTask,
  providerTaskAvailability,
  readinessFinding,
  refreshRecord,
} from '@tests/factories/anyProgram';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { delay } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import AutomationRow from '../index';
import ReadinessBlocks from '../ReadinessBlocks';
import RunConfirmation from '../RunConfirmation';

const finding = (kind: ReadinessFinding['kind'], id: string, message: string): ReadinessFinding =>
  readinessFinding({ id, kind, providerIds: [], message, clears: `Clears: ${message}` });

const readiness = (over: Partial<AutomationReadiness>): AutomationReadiness =>
  automationReadiness({ count: 214, ...over });

/** A destructive Radarr automation, named for its id so each test's row reads its own check. */
const automation = (id: number): AutomationDto =>
  buildAutomation({
    id,
    name: `Delete stale ${id}`,
    query: { id: 1, name: 'Stale Movies', contentType: 'movie' },
    queries: [{ queryId: 1, role: 'include', sortOrder: 0 }],
    provider: { id: 1, name: 'Radarr', type: 'RADARR' },
    taskId: 'deleteMovieWithFiles',
    schedule: '0 2 * * *',
  });

describe('ReadinessBlocks', () => {
  it("lists the automation's problems and what clears each finding that needs a fix", () => {
    render(
      <ReadinessBlocks
        readiness={readiness({
          problems: ["Radarr instance 1, this automation's provider, is not an active provider"],
          needsFix: [finding('no-provider', 'f2', 'Watched filter needs a Tautulli provider')],
        })}
      />
    );

    const needsFix = screen.getByRole('region', { name: 'Needs fix' });
    expect(needsFix).toHaveTextContent("this automation's provider, is not an active provider");
    expect(needsFix).toHaveTextContent('Clears: Watched filter needs a Tautulli provider');
  });
});

describe('RunConfirmation', () => {
  const props = {
    taskLabel: 'Delete movie + files',
    onCancel: () => {},
  };

  it('lists the reasons the held check gives that the run will be skipped, and how current that check is', () => {
    render(
      <RunConfirmation
        {...props}
        onConfirm={() => {}}
        readiness={readiness({
          problems: ["Radarr instance 1, this automation's provider, is not an active provider"],
          needsFix: [finding('no-provider', 'f2', 'Watched filter needs a Tautulli provider')],
          records: [
            refreshRecord({
              providerId: 2,
              provider: 'Radarr 4K',
              refreshedAt: 1_794_800_000,
              failedAt: 1_794_816_000,
              error: 'Timed out',
            }),
          ],
        })}
      />
    );

    expect(screen.getByText(/This run will be skipped/)).toBeInTheDocument();
    expect(
      screen.getByText(/this automation's provider, is not an active provider/)
    ).toBeInTheDocument();
    expect(screen.getByText('Watched filter needs a Tautulli provider')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'How current this is' })).toHaveTextContent(
      "Radarr 4K's library failed to refresh"
    );
  });
});

describe('Run Now on an automation row', () => {
  it('confirms a destructive Run Now at once, naming the task, without reading the check again', async () => {
    let checksMade = 0;
    server.use(
      mockProcedure(contract.providers.tasks, () => [
        providerTaskAvailability({
          providerId: 1,
          type: 'RADARR',
          tasks: [
            providerTask({ id: 'deleteMovieWithFiles', label: 'Delete movie', destructive: true }),
          ],
        }),
      ]),
      mockProcedure(contract.automations.readiness, async () => {
        checksMade++;
        await delay('infinite');
        return readiness({});
      })
    );
    const user = userEvent.setup();
    const onRun = vi.fn(async () => {});
    render(<AutomationRow automation={automation(105)} onRun={onRun} />);
    const button = screen.getByRole('button', { name: 'Run Delete stale 105 now' });
    await waitFor(() => expect(button).toBeEnabled());
    await waitFor(() => expect(checksMade).toBe(1));

    await user.click(button);

    expect(screen.getByText('Delete movie is destructive.')).toBeInTheDocument();
    expect(checksMade).toBe(1);
    await user.click(screen.getByRole('button', { name: 'Run now' }));
    expect(onRun).toHaveBeenCalledTimes(1);
  });
  it('confirms a Run Now of a destructive automation flagged for review as a run that will act', async () => {
    server.use(
      mockProcedure(contract.providers.tasks, () => [
        providerTaskAvailability({
          providerId: 1,
          type: 'RADARR',
          tasks: [
            providerTask({ id: 'deleteMovieWithFiles', label: 'Delete movie', destructive: true }),
          ],
        }),
      ]),
      mockProcedure(contract.automations.readiness, () =>
        readiness({ count: 30, largeShare: { of: 40 } })
      )
    );
    const user = userEvent.setup();
    const onRun = vi.fn(async () => {});
    render(<AutomationRow automation={automation(106)} onRun={onRun} />);
    await screen.findByRole('region', { name: 'Flagged for review' });
    const button = screen.getByRole('button', { name: 'Run Delete stale 106 now' });
    await waitFor(() => expect(button).toBeEnabled());

    await user.click(button);

    expect(screen.getByText('Delete movie is destructive.')).toBeInTheDocument();
    expect(screen.queryByText(/This run will be skipped/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Run now' }));
    expect(onRun).toHaveBeenCalledTimes(1);
  });
});

describe('A large share on an automation row', () => {
  it('shows a large share as a warning flagged for review, not as something that needs a fix', async () => {
    server.use(
      mockProcedure(contract.automations.readiness, () =>
        readiness({ count: 30, largeShare: { of: 40 } })
      )
    );
    render(<AutomationRow automation={automation(205)} />);

    const flag = await screen.findByRole('region', { name: 'Flagged for review' });
    expect(flag).toHaveTextContent('Would act on 30 of 40 titles, more than half the library');
    expect(screen.queryByRole('region', { name: 'Needs fix' })).not.toBeInTheDocument();
  });
});
