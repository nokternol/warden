import AsOfLine from '@app/components/AsOfLine';
import Badge from '@app/components/Badge';
import { rowTableStyles as table } from '@app/components/RowTable';
import TitleList from '@app/components/TitleList';
import type { AutomationRunDto } from '@app/hooks/useAutomationRuns';
import { useRunItems } from '@app/hooks/useRunItems';
import { RUN_STATUS } from '@app/lib/runStatus';
import { cn } from '@app/lib/utils/cn';
import { describeLeftOut } from '@contract/readiness';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import styles from './RunRow.module.css';

/** The run table's columns, in order — the header and every row's cells follow it. */
export const RUN_COLUMNS = ['Automation', 'Status', 'Ran at', 'Items', 'Details'].map((label) => ({
  label,
}));

function formatDate(dateStr: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(dateStr));
  } catch {
    return dateStr;
  }
}

export interface RunRowProps {
  run: AutomationRunDto;
  /** Whether the row starts with its targeted titles shown; the toggle still works. */
  defaultExpanded?: boolean;
}

/** One run in the Runs table; expands to the titles the run targeted. */
function Root({ run, defaultExpanded = false }: RunRowProps) {
  const [open, setOpen] = useState(defaultExpanded);
  const targetedAny = (run.itemCount ?? 0) > 0;

  return (
    <>
      <tr className={table.row}>
        <td className={table.nameCell}>
          <div className={styles.name}>
            {targetedAny ? (
              <ExpandToggle open={open} onToggle={() => setOpen(!open)} />
            ) : (
              <span className={styles.togglePlaceholder} aria-hidden />
            )}
            <div className="min-w-0">
              {run.automationName}
              {run.task && (
                <p className={styles.task}>{`${run.task.provider} · ${run.task.label}`}</p>
              )}
            </div>
          </div>
        </td>
        <td className={table.cell} data-label="Status">
          <Badge variant={RUN_STATUS[run.status].variant} size="sm">
            {RUN_STATUS[run.status].label}
          </Badge>
        </td>
        <td className={table.cell} data-label="Ran at">
          {formatDate(run.ranAt)}
          {run.freshness && <AsOfLine freshness={run.freshness} />}
        </td>
        <td className={table.cell} data-label="Items">
          {run.itemCount !== null ? run.itemCount : '—'}
        </td>
        <td className={table.blockCell}>
          {run.error !== null || run.leftOut === null ? (
            <span className={run.status === 'error' ? styles.error : undefined}>
              {run.error ?? <span className="max-lg:hidden">—</span>}
            </span>
          ) : null}
          {run.leftOut && (
            <p className="mt-1 text-text-secondary break-words">{describeLeftOut(run.leftOut)}</p>
          )}
        </td>
      </tr>
      {open && <TargetedItems runId={run.id} />}
    </>
  );
}

function ExpandToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const label = open ? 'Hide items' : 'Show items';
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={label}
      title={label}
      onClick={onToggle}
      className={styles.toggle}
    >
      <ChevronRight className={cn(styles.chevron, open && styles.chevronOpen)} aria-hidden />
    </button>
  );
}

/** The detail row listing a run's targeted titles. */
function TargetedItems({ runId }: { runId: number }) {
  const { items, ...pages } = useRunItems(runId);
  const titles = items?.map((item) => ({
    key: item.id,
    title: item.title,
    year: item.year,
    removed: item.deleted,
    outcome: item.outcome,
  }));
  return (
    <tr className={cn(table.detailRow, styles.itemsRow)}>
      <td colSpan={RUN_COLUMNS.length} className={cn(table.detailCell, styles.itemsCell)}>
        <TitleList
          pages={{ ...pages, titles }}
          what="this run's items"
          empty="No items recorded for this run."
        />
      </td>
    </tr>
  );
}

const RunRow = Root;

export default RunRow;
