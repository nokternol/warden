import RowTable from '@app/components/RowTable';
import type { AutomationRunDto } from '@app/hooks/useAutomationRuns';
import { render, screen, setupUser, within } from '@tests/helpers/component';
import { describe, expect, it } from 'vitest';
import RunRow, { RUN_COLUMNS } from '../index';

const run: AutomationRunDto = {
  id: 1,
  automationId: 1,
  automationName: 'Nightly Cleanup',
  task: { label: 'Unmonitor movie', provider: 'Radarr' },
  ranAt: '2026-06-04T02:00:00.000Z',
  status: 'success',
  itemCount: 5,
  error: null,
  freshness: null,
  createdAt: '2026-06-04T02:00:00.000Z',
};

function renderRow(row: AutomationRunDto, props: { defaultExpanded?: boolean } = {}) {
  return render(
    <table>
      <tbody>
        <RunRow run={row} {...props} />
      </tbody>
    </table>
  );
}

describe('RunRow', () => {
  it('says how current the copy the run acted on was', () => {
    renderRow({
      ...run,
      freshness: {
        asOf: 1_794_800_000,
        stale: [{ provider: 'Tautulli', kind: 'facts', failed: true }],
      },
    });

    expect(screen.getByRole('status', { name: 'How current this is' })).toHaveTextContent(
      /^As of .* · Tautulli's data failed to refresh$/
    );
  });

  it('shows no As of line for a run that acted on no copy', () => {
    renderRow(run);
    expect(screen.queryByRole('status', { name: 'How current this is' })).not.toBeInTheDocument();
  });

  it('expands to the titles the run targeted', async () => {
    const user = setupUser();
    renderRow(run);

    await user.click(screen.getByRole('button', { name: /show items/i }));

    expect(await screen.findByText('Alien')).toBeInTheDocument();
    expect(screen.getByText('Ronin')).toBeInTheDocument();
  });

  it('marks a title that has since left its source as removed', async () => {
    const user = setupUser();
    renderRow(run);

    await user.click(screen.getByRole('button', { name: /show items/i }));

    const heat = (await screen.findByText('Heat')).closest('li') as HTMLElement;
    expect(within(heat).getByText(/removed/i)).toBeInTheDocument();
    const alien = screen.getByText('Alien').closest('li') as HTMLElement;
    expect(within(alien).queryByText(/removed/i)).not.toBeInTheDocument();
  });

  it('can start expanded', async () => {
    renderRow(run, { defaultExpanded: true });

    expect(screen.queryByRole('button', { name: /hide items/i })).toBeInTheDocument();
    expect(await screen.findByText('Alien')).toBeInTheDocument();
  });

  it("spans an expanded run's titles across every column of the table head", async () => {
    render(
      <RowTable label="Runs" columns={RUN_COLUMNS}>
        <RunRow run={run} defaultExpanded />
      </RowTable>
    );

    const titles = (await screen.findByText('Alien')).closest('td') as HTMLTableCellElement;
    expect(titles.colSpan).toBe(screen.getAllByRole('columnheader').length);
  });

  it('says which task the run ran and in which provider', () => {
    renderRow({
      ...run,
      automationId: null,
      task: { label: 'Delete movie + files', provider: 'Radarr' },
    });

    expect(screen.getByText('Radarr · Delete movie + files')).toBeInTheDocument();
  });

  it('names no task for a system job run', () => {
    renderRow({ ...run, automationName: 'Catalog refresh', task: null });

    expect(screen.queryByText(/ · /)).not.toBeInTheDocument();
  });

  it('offers no expansion for a run that targeted nothing', () => {
    renderRow({ ...run, id: 2, status: 'error', itemCount: 0, error: 'Connection refused' });

    expect(screen.queryByRole('button', { name: /show items/i })).not.toBeInTheDocument();
  });

  it('says so when an expanded run recorded no items', async () => {
    const user = setupUser();
    renderRow({ ...run, id: 2, automationName: 'system:identity-resolution', itemCount: 3 });

    await user.click(screen.getByRole('button', { name: /show items/i }));

    expect(await screen.findByText(/no items recorded/i)).toBeInTheDocument();
  });

  it('labels a skipped run Invalid and shows its whole reason', () => {
    const reason = 'Tags filter names Radarr instance 3, which is not an active provider';
    renderRow({ ...run, id: 3, status: 'skipped', itemCount: 0, error: reason });

    expect(screen.getByText('Invalid')).toBeInTheDocument();
    expect(screen.queryByText('skipped')).not.toBeInTheDocument();
    expect(screen.getByText(reason)).toBeInTheDocument();
  });
});
