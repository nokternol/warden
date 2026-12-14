import type { AutomationDto } from '@app/hooks/useAutomations';
import { contract } from '@contract/index';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { automationRun, automation as buildAutomation } from '@tests/factories/anyProgram';
import { mockProcedure } from '@tests/mocks/contract';
import { goBack, routerAddress, setRouterAddress } from '@tests/mocks/next/router';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it } from 'vitest';
import RunsPage from '../index.page';

const automation = (id: number, name: string): AutomationDto =>
  buildAutomation({ id, name, query: null, provider: null });

const page = () =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <RunsPage />
    </SWRConfig>
  );

/** Records the automation each runs request asks for: its parameter, or null when absent. */
function recordRunsAsked(): string[] {
  const asked: string[] = [];
  server.use(
    mockProcedure(contract.automations.runs, ({ request }) => {
      const automationId = new URL(request.url).searchParams.get('automationId');
      asked.push(automationId ?? 'every');
      return {
        data: [
          automationRun({
            id: 1,
            automationName: automationId
              ? 'Run of automation ' + automationId
              : 'Run of every automation',
          }),
        ],
        total: 1,
      };
    })
  );
  return asked;
}

async function choose(name: string) {
  const user = userEvent.setup();
  await screen.findByRole('option', { name: 'Weekly' });
  const option = screen.getByRole('option', { name });
  await user.selectOptions(screen.getByLabelText('Automation'), option);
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
    setRouterAddress({ automationId: '3' }, '/runs');
    const asked = recordRunsAsked();
    page();
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    expect(asked.every((id) => id === '3')).toBe(true);
    expect(screen.getByLabelText('Automation')).toHaveDisplayValue('Nightly');
  });

  it('choosing an automation shows only its runs, and the address names it', async () => {
    setRouterAddress({}, '/runs');
    const asked = recordRunsAsked();
    page();
    await choose('Weekly');
    await waitFor(() => expect(asked.at(-1)).toBe('4'));
    expect(routerAddress()).toEqual({ pathname: '/runs', query: { automationId: '4' } });
    expect(screen.getByLabelText('Automation')).toHaveDisplayValue('Weekly');
  });

  it("choosing All automations shows every automation's runs, and the address names none", async () => {
    setRouterAddress({ automationId: '3' }, '/runs');
    const asked = recordRunsAsked();
    page();
    await choose('All automations');
    await waitFor(() => expect(asked.at(-1)).toBe('every'));
    expect(routerAddress().query).toStrictEqual({});
    expect(screen.getByLabelText('Automation')).toHaveDisplayValue('All automations');
  });

  it("an address naming no readable automation shows every automation's runs", async () => {
    setRouterAddress({ automationId: 'x' }, '/runs');
    const asked = recordRunsAsked();
    page();
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    expect(asked.every((id) => id === 'every')).toBe(true);
    expect(screen.getByLabelText('Automation')).toHaveDisplayValue('All automations');
  });

  it('the box and the runs follow the address when it changes from outside: a link, then Back', async () => {
    setRouterAddress({ automationId: '3' }, '/runs');
    recordRunsAsked();
    page();
    await waitFor(() => expect(screen.getByLabelText('Automation')).toHaveDisplayValue('Nightly'));
    act(() => setRouterAddress({ automationId: '4' }, '/runs'));
    expect(screen.getByLabelText('Automation')).toHaveDisplayValue('Weekly');
    expect(await screen.findByText('Run of automation 4')).toBeInTheDocument();
    act(() => goBack());
    expect(screen.getByLabelText('Automation')).toHaveDisplayValue('Nightly');
    expect(await screen.findByText('Run of automation 3')).toBeInTheDocument();
  });

  it('a choice adds no history entry: Back after two choices returns to the page before Runs', async () => {
    setRouterAddress({}, '/automations');
    setRouterAddress({}, '/runs');
    recordRunsAsked();
    page();
    await choose('Weekly');
    await waitFor(() => expect(routerAddress().query.automationId).toBe('4'));
    await choose('Nightly');
    await waitFor(() => expect(routerAddress().query.automationId).toBe('3'));
    act(() => goBack());
    expect(routerAddress().pathname).toBe('/automations');
  });

  it('the header and statuses read consistently', async () => {
    setRouterAddress({}, '/runs');
    page();
    expect(await screen.findByRole('columnheader', { name: 'Details' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Ran at' })).toBeInTheDocument();
    expect((await screen.findAllByText('Succeeded')).length).toBeGreaterThan(0);
    expect(screen.getByText('Failed')).toBeInTheDocument();
  });
});
