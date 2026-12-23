import type { AutomationDto } from '@app/hooks/useAutomations';
import type { AutomationReadiness } from '@contract/automations';
import { contract } from '@contract/index';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  automationMatch,
  automationMatches,
  automationReadiness,
  automation as buildAutomation,
  refreshRecord,
} from '@tests/factories/anyProgram';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { describe, expect, it } from 'vitest';
import AutomationRow from '../index';

const readiness = (over: Partial<AutomationReadiness>): AutomationReadiness =>
  automationReadiness({ count: 3, ...over });

/** A Radarr automation, named for its id so each test's row reads its own check. */
const automation = (id: number): AutomationDto =>
  buildAutomation({
    id,
    name: `Unmonitor stale ${id}`,
    query: { id: 1, name: 'Stale Movies', contentType: 'movie' },
    queries: [{ queryId: 1, role: 'include', sortOrder: 0 }],
    provider: { id: 1, name: 'Radarr', type: 'RADARR' },
    taskId: 'unmonitorMovie',
    schedule: '0 2 * * *',
  });

const row = (id: number) =>
  render(
    <table>
      <tbody>
        <AutomationRow automation={automation(id)} />
      </tbody>
    </table>
  );

describe('What an automation would act on now, on its row', () => {
  it('says how many titles it would act on now', async () => {
    server.use(mockProcedure(contract.automations.readiness, () => readiness({ count: 3 })));
    row(701);

    expect(await screen.findByText('Would act on 3 titles')).toBeInTheDocument();
  });

  it('lists the titles it would act on, in one step', async () => {
    server.use(
      mockProcedure(contract.automations.readiness, () => readiness({ count: 2 })),
      mockProcedure(contract.automations.matches, () =>
        automationMatches({
          data: [
            automationMatch({ mediaItemId: 1, title: 'Alien', year: 1979 }),
            automationMatch({ mediaItemId: 2, title: 'Heat', year: 1995 }),
          ],
          total: 2,
        })
      )
    );
    const user = userEvent.setup();
    row(702);

    await user.click(await screen.findByRole('button', { name: 'Would act on 2 titles' }));

    const titles = await screen.findAllByRole('listitem');
    expect(titles.map((t) => t.textContent)).toEqual(['Alien1979', 'Heat1995']);
  });

  it('states a flagged count once, and the flag opens the titles', async () => {
    server.use(
      mockProcedure(contract.automations.readiness, () =>
        readiness({ count: 30, largeShare: { of: 40 } })
      )
    );
    const user = userEvent.setup();
    row(703);

    const flag = await screen.findByRole('region', { name: 'Flagged for review' });
    expect(screen.getAllByText(/Would act on 30/)).toHaveLength(1);
    await user.click(within(flag).getByRole('button', { name: /Would act on 30 of 40 titles/ }));
    expect(await screen.findByText('Brazil')).toBeInTheDocument();
  });

  it('says how current the copy its titles come from is', async () => {
    server.use(
      mockProcedure(contract.automations.readiness, () => readiness({ count: 1 })),
      mockProcedure(contract.automations.matches, () =>
        automationMatches({
          data: [automationMatch({ mediaItemId: 1, title: 'Alien', year: 1979 })],
          total: 1,
          records: [
            refreshRecord({
              providerId: 1,
              provider: 'Radarr',
              refreshedAt: 1_794_816_000,
              failedAt: 1_794_900_000,
              error: 'Timed out',
            }),
          ],
        })
      )
    );
    const user = userEvent.setup();
    row(704);

    await user.click(await screen.findByRole('button', { name: 'Would act on 1 title' }));

    expect(await screen.findByRole('status', { name: 'How current this is' })).toHaveTextContent(
      "Radarr's library failed to refresh"
    );
  });

  it('says when it would act on nothing, with nothing to open', async () => {
    server.use(mockProcedure(contract.automations.readiness, () => readiness({ count: 0 })));
    row(705);

    expect(await screen.findByText('Would act on no titles')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Would act on/ })).not.toBeInTheDocument();
  });

  it('says why when its check could not count, with nothing to open', async () => {
    server.use(
      mockProcedure(contract.automations.readiness, () =>
        readiness({ count: null, countError: 'Radarr is not reachable' })
      )
    );
    row(706);

    expect(
      await screen.findByText(/Couldn't work out what this would act on: Radarr is not reachable/)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Would act on/ })).not.toBeInTheDocument();
  });

  it('says how many titles are left out, beside what it would act on', async () => {
    server.use(
      mockProcedure(contract.automations.readiness, () =>
        readiness({ count: 3, leftOut: { count: 2, facts: ['Watched'] } })
      )
    );
    row(707);

    expect(
      await screen.findByRole('button', { name: 'Would act on 3 titles' })
    ).toBeInTheDocument();
    expect(
      screen.getByText('2 titles left out: no connected service has reported Watched for them')
    ).toBeInTheDocument();
  });

  it('says why when every title is left out, with nothing to open', async () => {
    server.use(
      mockProcedure(contract.automations.readiness, () =>
        readiness({ count: 0, leftOut: { count: 2, facts: ['Watched'] } })
      )
    );
    row(708);

    expect(await screen.findByText('Would act on no titles')).toBeInTheDocument();
    expect(
      screen.getByText('2 titles left out: no connected service has reported Watched for them')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Would act on/ })).not.toBeInTheDocument();
  });

  it('keeps the sentence beside a flagged large share', async () => {
    server.use(
      mockProcedure(contract.automations.readiness, () =>
        readiness({ count: 30, largeShare: { of: 40 }, leftOut: { count: 2, facts: ['Watched'] } })
      )
    );
    row(709);

    await screen.findByRole('region', { name: 'Flagged for review' });
    expect(screen.getAllByText(/left out/)).toHaveLength(1);
    expect(screen.getAllByText(/Would act on 30/)).toHaveLength(1);
  });

  it('says nothing about titles left out when none were', async () => {
    server.use(mockProcedure(contract.automations.readiness, () => readiness({ count: 3 })));
    row(710);

    expect(
      await screen.findByRole('button', { name: 'Would act on 3 titles' })
    ).toBeInTheDocument();
    expect(screen.queryByText(/left out/)).not.toBeInTheDocument();
  });
});
