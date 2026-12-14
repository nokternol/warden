import type { AutomationDto } from '@app/hooks/useAutomations';
import { contract } from '@contract/index';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { automationRun, automation as buildAutomation } from '@tests/factories/anyProgram';
import { mockProcedure } from '@tests/mocks/contract';
import {
  goBack,
  holdRouterWrites,
  routerAddress,
  setRouterAddress,
} from '@tests/mocks/next/router';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it } from 'vitest';
import RunsPage from '../index.page';

const automation = (id: number, name: string): AutomationDto =>
  buildAutomation({ id, name, query: null, provider: null });

/** What a runs request asks for when it names no automation. */
const EVERY_AUTOMATION = 'every';

/** Opens the Runs page at an address holding `query`, as a link to it would. */
function openRuns(query: Record<string, string | undefined>) {
  setRouterAddress(query, '/runs');
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <RunsPage />
    </SWRConfig>
  );
}

const automationBox = () => screen.getByLabelText('Automation');

/**
 * Records the automation each runs request asks for: its id, or EVERY_AUTOMATION. Each answer is
 * one run named for what was asked.
 */
function recordRunsAsked(): string[] {
  const asked: string[] = [];
  server.use(
    mockProcedure(contract.automations.runs, ({ request }) => {
      const automationId = new URL(request.url).searchParams.get('automationId');
      asked.push(automationId ?? EVERY_AUTOMATION);
      const automationName = automationId
        ? `Run of automation ${automationId}`
        : 'Run of every automation';
      return { data: [automationRun({ id: 1, automationName })], total: 1 };
    })
  );
  return asked;
}

/** Picks an option in the Automation box, once the automations have loaded. */
async function choose(name: string) {
  const user = userEvent.setup();
  await screen.findByRole('option', { name: 'Weekly' });
  const option = screen.getByRole('option', { name });
  await user.selectOptions(automationBox(), option);
}

describe('Runs by automation', () => {
  beforeEach(() => {
    server.use(
      mockProcedure(contract.automations.list, () => [
        automation(3, 'Nightly'),
        automation(4, 'Weekly'),
      ])
    );
  });

  it('a deep link shows only that automation', async () => {
    const asked = recordRunsAsked();
    openRuns({ automationId: '3' });
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    expect(asked.every((id) => id === '3')).toBe(true);
    expect(automationBox()).toHaveDisplayValue('Nightly');
  });

  it('choosing an automation shows only its runs, and the address names it', async () => {
    const asked = recordRunsAsked();
    openRuns({});
    await choose('Weekly');
    await waitFor(() => expect(asked.at(-1)).toBe('4'));
    expect(routerAddress()).toEqual({ pathname: '/runs', query: { automationId: '4' } });
    expect(automationBox()).toHaveDisplayValue('Weekly');
  });

  it("choosing All automations shows every automation's runs, and the address names none", async () => {
    const asked = recordRunsAsked();
    openRuns({ automationId: '3' });
    await choose('All automations');
    await waitFor(() => expect(asked.at(-1)).toBe(EVERY_AUTOMATION));
    expect(routerAddress().query).toStrictEqual({});
    expect(automationBox()).toHaveDisplayValue('All automations');
  });

  it("an address naming no readable automation shows every automation's runs", async () => {
    const asked = recordRunsAsked();
    openRuns({ automationId: 'x' });
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    expect(asked.every((id) => id === EVERY_AUTOMATION)).toBe(true);
    expect(automationBox()).toHaveDisplayValue('All automations');
  });

  it('the box and the runs follow the address when it changes from outside: a link, then Back', async () => {
    recordRunsAsked();
    openRuns({ automationId: '3' });
    await waitFor(() => expect(automationBox()).toHaveDisplayValue('Nightly'));
    act(() => setRouterAddress({ automationId: '4' }, '/runs'));
    expect(automationBox()).toHaveDisplayValue('Weekly');
    expect(await screen.findByText('Run of automation 4')).toBeInTheDocument();
    act(() => goBack());
    expect(automationBox()).toHaveDisplayValue('Nightly');
    expect(await screen.findByText('Run of automation 3')).toBeInTheDocument();
  });

  it('a choice adds no history entry: Back after two choices returns to the page before Runs', async () => {
    setRouterAddress({}, '/automations');
    recordRunsAsked();
    openRuns({});
    await choose('Weekly');
    await waitFor(() => expect(routerAddress().query.automationId).toBe('4'));
    await choose('Nightly');
    await waitFor(() => expect(routerAddress().query.automationId).toBe('3'));
    act(() => goBack());
    expect(routerAddress().pathname).toBe('/automations');
  });

  it("after moving to a later page of runs, choosing another automation shows that automation's first page", async () => {
    const requests: { automationId: string | null; offset: string | null }[] = [];
    server.use(
      mockProcedure(contract.automations.runs, ({ request }) => {
        const params = new URL(request.url).searchParams;
        requests.push({ automationId: params.get('automationId'), offset: params.get('offset') });
        return { data: [automationRun({ id: 1 })], total: 60 };
      })
    );
    openRuns({ automationId: '3' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    await waitFor(() => expect(requests.at(-1)?.offset).toBe('25'));
    await choose('Weekly');
    await waitFor(() => expect(requests.at(-1)).toStrictEqual({ automationId: '4', offset: '0' }));
    expect(screen.getByText(/^Page 1 ·/)).toBeInTheDocument();
  });

  it.each([
    {
      address: { automationId: '3' },
      wording: 'This automation has not run yet.',
    },
    {
      address: {},
      wording: 'Runs will appear here once your automations have executed.',
    },
  ])(
    'the empty state says whether one automation or every automation has no runs',
    async ({ address, wording }) => {
      server.use(mockProcedure(contract.automations.runs, () => ({ data: [], total: 0 })));
      openRuns(address);
      expect(await screen.findByText(wording)).toBeInTheDocument();
    }
  );

  it('every choice keeps a parameter the page does not know', async () => {
    recordRunsAsked();
    openRuns({ automationId: '3', source: 'dashboard' });
    await choose('Weekly');
    await waitFor(() =>
      expect(routerAddress().query).toStrictEqual({ automationId: '4', source: 'dashboard' })
    );
    await choose('All automations');
    await waitFor(() => expect(routerAddress().query).toStrictEqual({ source: 'dashboard' }));
  });

  it('the box shows a choice at once while it is on its way, and the runs follow when it lands', async () => {
    setRouterAddress({}, '/runs');
    const asked = recordRunsAsked();
    openRuns({});
    await screen.findByRole('option', { name: 'Weekly' });
    const release = holdRouterWrites();
    await choose('Weekly');
    expect(automationBox()).toHaveDisplayValue('Weekly');
    expect(asked).not.toContain('4');
    expect(routerAddress().query).toStrictEqual({});
    act(() => release());
    await waitFor(() => expect(asked.at(-1)).toBe('4'));
    expect(automationBox()).toHaveDisplayValue('Weekly');
    expect(routerAddress().query).toStrictEqual({ automationId: '4' });
  });

  it('the header and statuses read consistently', async () => {
    openRuns({});
    expect(await screen.findByRole('columnheader', { name: 'Details' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Ran at' })).toBeInTheDocument();
    expect((await screen.findAllByText('Succeeded')).length).toBeGreaterThan(0);
    expect(screen.getByText('Failed')).toBeInTheDocument();
  });
});
