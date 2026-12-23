import type { AutomationRunDto } from '@app/hooks/useAutomationRuns';
import { contract } from '@contract/index';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { automationRun, runItem } from '@tests/factories/anyProgram';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { HttpResponse, http } from 'msw';
import { SWRConfig } from 'swr';
import { describe, expect, it } from 'vitest';
import RunRow from '../index';

const run: AutomationRunDto = automationRun({
  id: 50,
  automationId: 1,
  automationName: 'Nightly',
  task: { label: 'Unmonitor movie', provider: 'Radarr' },
  status: 'error',
  itemCount: 150,
  error: `Connection refused ${'x'.repeat(120)} at the end`,
});

const row = () =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <table>
        <tbody>
          <RunRow run={run} />
        </tbody>
      </table>
    </SWRConfig>
  );

describe('RunRow details', () => {
  it('shows the whole error without hover', () => {
    row();
    expect(screen.getByText(/at the end$/)).toBeInTheDocument();
  });

  it('reaches every item beyond the first page', async () => {
    server.use(
      mockProcedure(contract.automations.runItems, ({ request }) => {
        const url = new URL(request.url);
        const offset = Number(url.searchParams.get('offset') ?? 0);
        const limit = Number(url.searchParams.get('limit') ?? 100);
        const all = Array.from({ length: 150 }, (_, i) =>
          runItem({ id: i, mediaItemId: i, title: `Title ${i}`, year: null })
        );
        return { data: all.slice(offset, offset + limit), total: 150 };
      })
    );
    const user = userEvent.setup();
    row();
    await user.click(screen.getByRole('button', { name: 'Show items' }));
    expect(await screen.findByText('Title 99')).toBeInTheDocument();
    expect(screen.getByText(/showing 100 of 150/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show more items' }));
    expect(await screen.findByText('Title 149')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show more items' })).not.toBeInTheDocument();
  });

  it('says so when more items fail to load, keeping those already shown', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get('*/api/automations/runs/50/items', () => {
        calls += 1;
        if (calls > 1) return new HttpResponse(null, { status: 500 });
        return HttpResponse.json({
          status: 'ok',
          data: {
            data: Array.from({ length: 100 }, (_, i) =>
              runItem({ id: i, mediaItemId: i, title: `Title ${i}`, year: 2000 })
            ),
            total: 150,
          },
        });
      })
    );
    row();
    await user.click(screen.getByRole('button', { name: 'Show items' }));
    expect(await screen.findByText('Title 99')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show more items' }));
    expect(await screen.findByText(/couldn.t load more items/i)).toBeInTheDocument();
    expect(screen.getByText('Title 99')).toBeInTheDocument();
  });

  it('shows which titles of a failed run were not done', async () => {
    server.use(
      mockProcedure(contract.automations.runItems, () => ({
        data: [
          runItem({ id: 1, mediaItemId: 1, title: 'Alien', year: 1979, outcome: 'done' }),
          runItem({ id: 2, mediaItemId: 2, title: 'Brazil', year: 1985, outcome: 'notDone' }),
        ],
        total: 2,
      }))
    );
    const user = userEvent.setup();
    row();
    await user.click(screen.getByRole('button', { name: 'Show items' }));

    const marks = await screen.findAllByText('Not done');
    expect(marks).toHaveLength(1);
    expect(marks[0].closest('li')).toHaveTextContent('Brazil');
  });
});

describe('RunRow details — titles left out', () => {
  const sentence = '2 titles left out: no connected service has reported Watched for them';
  const left = { count: 2, facts: ['Watched'] };

  it('shows what a successful run left out, with no dash', () => {
    render(
      <table>
        <tbody>
          <RunRow
            run={automationRun({ status: 'success', itemCount: 0, error: null, leftOut: left })}
          />
        </tbody>
      </table>
    );

    expect(screen.getByText(sentence)).toBeInTheDocument();
    expect(screen.queryByText('—')).not.toBeInTheDocument();
  });

  it('shows both the error and what was left out', () => {
    render(
      <table>
        <tbody>
          <RunRow
            run={automationRun({ status: 'error', error: 'Connection refused', leftOut: left })}
          />
        </tbody>
      </table>
    );

    expect(screen.getByText('Connection refused')).toBeInTheDocument();
    expect(screen.getByText(sentence)).toBeInTheDocument();
  });

  it('says nothing about titles left out when none were', () => {
    render(
      <table>
        <tbody>
          <RunRow
            run={automationRun({ status: 'success', itemCount: 0, error: null, leftOut: null })}
          />
        </tbody>
      </table>
    );

    expect(screen.queryByText(/left out/)).not.toBeInTheDocument();
  });
});
