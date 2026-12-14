import AppLayout from '@app/components/AppLayout';
import AsyncBoundary, { LoadError } from '@app/components/AsyncBoundary';
import Button from '@app/components/Button';
import EmptyState from '@app/components/EmptyState';
import RowTable from '@app/components/RowTable';
import RunRow, { RUN_COLUMNS } from '@app/components/RunRow';
import SidebarNav from '@app/components/SidebarNav';
import TopBar from '@app/components/TopBar';
import { useAddressBar } from '@app/hooks/useAddressBar';
import { RUNS_PAGE_SIZE, useAutomationRuns } from '@app/hooks/useAutomationRuns';
import { type AutomationDto, useAutomations } from '@app/hooks/useAutomations';
import { readRunsUrl, runsUrlOver } from '@app/lib/runsUrl';
import { guardPage } from '@app/lib/utils/guardPage';
import { History } from 'lucide-react';
import type { GetServerSideProps } from 'next';

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const refusal = await guardPage(ctx);
  if (refusal) return refusal;
  return { props: {} };
};

/** The Automation box's first option, which stands for every automation. */
const EVERY_AUTOMATION_OPTION = 0;

/**
 * The automation an option of the Automation box stands for: the first is every automation, then
 * each automation offered, in order.
 */
function automationAtOption(
  optionIndex: number,
  automations: AutomationDto[] | undefined
): number | undefined {
  if (optionIndex === EVERY_AUTOMATION_OPTION) return undefined;
  return automations?.[optionIndex - 1]?.id;
}

const RunsIcon = () => <History size={28} strokeWidth={1.25} aria-hidden="true" />;

export default function RunsPage() {
  const address = useAddressBar();
  // The runs follow the chosen automation as the address shows it; the box shows it as asked for.
  const shownAutomation = readRunsUrl(address.shown);
  const askedAutomation = readRunsUrl(address.asked);
  const { automations, error: automationsError, refresh: refreshAutomations } = useAutomations();
  const { runs, total, error, refresh, page, nextPage, prevPage } = useAutomationRuns({
    automationId: shownAutomation,
  });
  const hasMore = (page + 1) * RUNS_PAGE_SIZE < total;
  const hasPrev = page > 0;

  return (
    <AppLayout sidebar={<SidebarNav />} topBar={<TopBar title="Runs" />}>
      <div className="p-4 sm:p-6 space-y-4 max-w-5xl">
        <div className="max-w-xs">
          <label
            htmlFor="runs-automation"
            className="block text-sm font-medium text-text-secondary mb-1"
          >
            Automation
          </label>
          <select
            id="runs-automation"
            className="field"
            value={askedAutomation ?? ''}
            onChange={(e) => {
              const chosen = automationAtOption(e.target.selectedIndex, automations);
              address.change((params) => runsUrlOver(params, chosen));
            }}
          >
            <option value="">All automations</option>
            {automations?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          {automationsError && (
            <div className="mt-2">
              <LoadError what="automation names" onRetry={() => refreshAutomations()} />
            </div>
          )}
        </div>

        <AsyncBoundary
          data={runs}
          error={error}
          onRetry={() => refresh()}
          what="runs"
          isEmpty={(list) => list.length === 0 && page === 0}
          empty={
            <div className="rounded-lg border border-border bg-surface-panel">
              <EmptyState
                icon={<RunsIcon />}
                title="No runs yet"
                description={
                  shownAutomation === undefined
                    ? 'Runs will appear here once your automations have executed.'
                    : 'This automation has not run yet.'
                }
              />
            </div>
          }
        >
          {(list) => (
            <div className="rounded-lg border border-border bg-surface-panel">
              <RowTable label="Runs" columns={RUN_COLUMNS}>
                {list.map((run) => (
                  <RunRow key={run.id} run={run} />
                ))}
              </RowTable>
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-divider">
                <span className="text-xs text-text-secondary">
                  Page {page + 1} · {total} {total === 1 ? 'run' : 'runs'}
                </span>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" onClick={prevPage} disabled={!hasPrev}>
                    Previous
                  </Button>
                  <Button variant="secondary" size="sm" onClick={nextPage} disabled={!hasMore}>
                    Next
                  </Button>
                </div>
              </div>
            </div>
          )}
        </AsyncBoundary>
      </div>
    </AppLayout>
  );
}
