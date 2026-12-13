import Badge from '@app/components/Badge';
import Button from '@app/components/Button';
import { useFilterSummaryLookups } from '@app/hooks/useMediaLookups';
import type { MediaQueryRecord } from '@app/hooks/useMediaQueries';
import { useMediaRules } from '@app/hooks/useMediaRules';
import { canOpenInMedia } from '@app/lib/mediaUrl';
import { summarizeFilters } from '@app/lib/utils/filterSummary';
import { Clapperboard, Trash2 } from 'lucide-react';
import { useState } from 'react';

/** How the query list labels a query its findings say cannot be trusted. */
const QUERY_LIST_BADGE = {
  broken: { variant: 'error', label: 'Broken' },
} as const;

export default function QueryRow({
  query,
  onLoad,
  onDelete,
}: {
  query: MediaQueryRecord;
  onLoad: () => void;
  /** Rejects when the delete fails; the confirmation then stays and says why. */
  onDelete: () => unknown;
}) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { rules } = useMediaRules();
  const lookups = useFilterSummaryLookups();
  const parts = summarizeFilters(query.filters, rules ?? [], query.contentType);
  // Until the served rules have loaded, whether Media can show the query is not known.
  const openable = rules !== undefined && canOpenInMedia(query, rules);
  const filterLost = rules !== undefined && !openable;
  const date = new Date(query.createdAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const remove = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDelete();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Couldn't delete the query.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="px-4 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium text-text-primary break-words min-w-0">
              {query.name}
            </p>
            {query.health.queryList !== 'clear' && (
              <Badge variant={QUERY_LIST_BADGE[query.health.queryList].variant} size="sm">
                {QUERY_LIST_BADGE[query.health.queryList].label}
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            {parts.length > 0 ? (
              parts.map((part) => (
                <span
                  key={part}
                  className="inline-flex items-center px-1.5 py-0.5 rounded-sm text-xs bg-surface-bg text-text-secondary border border-border"
                >
                  {part}
                </span>
              ))
            ) : (
              <span className="text-xs text-text-muted">No filters</span>
            )}
          </div>
          {lookups.failed && (
            <p className="text-xs text-text-secondary mt-1.5">
              Couldn't load filter names, so some filters show a count instead.
            </p>
          )}
          {filterLost && (
            <p className="text-xs text-text-secondary mt-1.5">
              Uses a filter that is no longer available, so it can't open in Media.
            </p>
          )}
          {query.health.findings.map((finding) => (
            <p key={finding.id} className="text-xs text-text-secondary mt-1.5 break-words">
              {finding.message}. <span className="text-text-muted">{finding.clears}</span>
            </p>
          ))}
          <p className="text-xs text-text-muted mt-1.5">{date}</p>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {confirming ? (
            <>
              <span className="text-xs text-danger-text font-medium">Delete?</span>
              <Button
                type="button"
                variant="danger"
                size="sm"
                disabled={deleting}
                onClick={() => {
                  void remove();
                }}
              >
                {deleting ? 'Deleting…' : 'Delete'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setConfirming(false)}
              >
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-label={`Load ${query.name} in Media`}
                disabled={!openable}
                onClick={onLoad}
                className="gap-1.5"
              >
                <Clapperboard size={16} strokeWidth={2} aria-hidden="true" />
                Load
              </Button>
              <button
                type="button"
                onClick={() => setConfirming(true)}
                aria-label={`Delete query "${query.name}"`}
                className="flex items-center justify-center size-11 lg:size-8 rounded text-text-muted hover:text-danger-text hover:bg-danger/10 transition-colors duration-150"
              >
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
      {deleteError && (
        <p role="alert" className="mt-2 text-xs text-danger-text">
          {deleteError}
        </p>
      )}
    </div>
  );
}
