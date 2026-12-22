import { LoadError, SkeletonRows } from '@app/components/AsyncBoundary';
import Badge from '@app/components/Badge';
import Button from '@app/components/Button';
import { cn } from '@app/lib/utils/cn';
import type { ItemOutcome } from '@contract/schemas';
import styles from './TitleList.module.css';

/** One title in the list, by its year, marked when it has since left its source or a run did not finish it. */
export interface ListedTitle {
  key: number;
  title: string | null;
  year: number | null;
  removed?: boolean;
  /** What a run's task did to the title; absent for a title no run acted on. */
  outcome?: ItemOutcome;
}

/** The mark a title with each outcome carries; a done title carries none. */
const OUTCOME_MARK: Record<
  ItemOutcome,
  { label: string; variant: 'error' | 'warning' } | undefined
> = {
  done: undefined,
  notDone: { label: 'Not done', variant: 'error' },
  unconfirmed: { label: 'Not confirmed', variant: 'warning' },
};

/** A listing of titles fetched a page at a time, as its hook answers it. */
export interface TitlePages {
  /** Every title fetched so far; undefined until the first page answers. */
  titles?: ListedTitle[];
  total: number;
  error?: unknown;
  isFetchingMore: boolean;
  loadMore: () => unknown;
  refresh: () => unknown;
}

/**
 * Titles with their years, a page at a time: the titles a run targeted, or the titles an
 * automation would act on now. It reads nothing itself; `what` names the list in a load error and
 * `empty` says what an empty one means.
 */
export default function TitleList({
  pages: { titles, total, error, isFetchingMore, loadMore, refresh },
  what,
  empty,
}: {
  pages: TitlePages;
  what: string;
  empty: string;
}) {
  if (!titles) {
    return error ? <LoadError what={what} onRetry={() => refresh()} /> : <SkeletonRows count={2} />;
  }
  if (titles.length === 0) return <p className={styles.note}>{empty}</p>;

  return (
    <>
      <ul className={styles.itemList}>
        {titles.map((title) => (
          <Title key={title.key} title={title} />
        ))}
      </ul>
      {total > titles.length && (
        <div className={styles.pageNote}>
          <span>
            Showing {titles.length} of {total} items
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isFetchingMore}
            onClick={() => {
              void loadMore();
            }}
          >
            Show more items
          </Button>
        </div>
      )}
      {error && <LoadError what="more items" onRetry={() => refresh()} />}
    </>
  );
}

function Title({ title: { title, year, removed, outcome } }: { title: ListedTitle }) {
  const mark = outcome === undefined ? undefined : OUTCOME_MARK[outcome];
  return (
    <li className={cn(styles.item, removed && styles.itemRemoved)}>
      <span className={cn(styles.itemTitle, removed && styles.itemTitleRemoved)}>
        {title ?? 'Untitled'}
      </span>
      {year !== null && <span className={styles.itemYear}>{year}</span>}
      {removed && (
        <Badge variant="default" size="sm" title="This item has since left its source">
          Removed
        </Badge>
      )}
      {mark && (
        <Badge variant={mark.variant} size="sm">
          {mark.label}
        </Badge>
      )}
    </li>
  );
}
