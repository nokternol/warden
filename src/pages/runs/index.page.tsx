import AppLayout from '@app/components/AppLayout';
import AsyncBoundary, { LoadError } from '@app/components/AsyncBoundary';
import Button from '@app/components/Button';
import EmptyState from '@app/components/EmptyState';
import RowTable from '@app/components/RowTable';
import RunRow, { RUN_COLUMNS } from '@app/components/RunRow';
import SidebarNav from '@app/components/SidebarNav';
import TopBar from '@app/components/TopBar';
import { RUNS_PAGE_SIZE, useAutomationRuns } from '@app/hooks/useAutomationRuns';
import { useAutomations } from '@app/hooks/useAutomations';
import { runsUrlOver } from '@app/lib/runsUrl';
import { guardPage } from '@app/lib/utils/guardPage';
import { History } from 'lucide-react';
import type { GetServerSideProps } from 'next';
import { useRouter } from 'next/router';

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const refusal = await guardPage(ctx);
  if (refusal) return refusal;
  return { props: {} };
};

const RunsIcon = () => <History size={28} strokeWidth={1.25} aria-hidden="true" />;

export default function RunsPage() {
  const router = useRouter();
  const param = router.query.automationId;
  const automationId = typeof param === 'string' && /^\d+$/.test(param) ? Number(param) : undefined;
  const { automations, error: automationsError, refresh: refreshAutomations } = useAutomations();
  const { runs, total, error, refresh, page, nextPage, prevPage } = useAutomationRuns({
    automationId,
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
            value={automationId ?? ''}
            onChange={(e) => {
              const chosen = e.target.value ? Number(e.target.value) : undefined;
              void router.replace(
                {
                  pathname: router.pathname,
                  query: runsUrlOver(router.query, chosen),
                },
                undefined,
                { shallow: true }
              );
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
                  automationId === undefined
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
