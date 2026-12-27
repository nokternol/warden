import AdditionRow from '@app/components/AdditionRow';
import AppLayout from '@app/components/AppLayout';
import AsOfLine from '@app/components/AsOfLine';
import AsyncBoundary from '@app/components/AsyncBoundary';
import Button from '@app/components/Button';
import EmptyState from '@app/components/EmptyState';
import SidebarNav from '@app/components/SidebarNav';
import TopBar from '@app/components/TopBar';
import { useAdditions } from '@app/hooks/useAdditions';
import { guardPage } from '@app/lib/utils/guardPage';
import type { WaitingFor } from '@contract/additions';
import { ListPlus } from 'lucide-react';
import type { GetServerSideProps } from 'next';

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const refusal = await guardPage(ctx);
  if (refusal) return refusal;
  return { props: {} };
};

/** What the empty list says is missing, and the next step that fixes it. */
function emptyStateFor(waitingFor: WaitingFor) {
  switch (waitingFor) {
    case 'playHistory':
      return {
        title: 'No watch history to go on',
        description: 'Connect Tautulli, Plex or Jellyfin, or check that its last refresh worked.',
        action: { label: 'Providers', href: '/settings' },
      };
    case 'titleFinder':
      return {
        title: 'Nothing to search with',
        description: 'Connect Seerr so Warden can look for films by theme.',
        action: { label: 'Providers', href: '/settings' },
      };
    case 'firstRun':
      return {
        title: 'Not searched yet',
        description: 'Warden searches once a day. You can run Library additions now from System.',
        action: { label: 'System', href: '/system' },
      };
    case null:
      return {
        title: 'Nothing matches yet',
        description: "No film you don't have shares two themes your viewers favour.",
        action: undefined,
      };
  }
}

const AdditionsIcon = () => <ListPlus size={28} strokeWidth={1.25} aria-hidden="true" />;

export default function AdditionsPage() {
  const {
    additions,
    total,
    records,
    waitingFor,
    error,
    refresh,
    hasMore,
    isFetchingMore,
    loadMore,
  } = useAdditions();

  return (
    <AppLayout sidebar={<SidebarNav />} topBar={<TopBar title="Additions" />}>
      <div className="p-4 sm:p-6 space-y-4 max-w-5xl">
        <p className="text-sm text-text-secondary">
          Films you don't have, whose themes match what your viewers watch most.
        </p>
        {records && <AsOfLine records={records} />}

        <AsyncBoundary
          data={additions}
          error={error}
          onRetry={() => refresh()}
          what="additions"
          isEmpty={(list) => list.length === 0}
          empty={
            <div className="rounded-lg border border-border bg-surface-panel">
              <EmptyState icon={<AdditionsIcon />} {...emptyStateFor(waitingFor)} />
            </div>
          }
        >
          {(list) => (
            <div className="rounded-lg border border-border bg-surface-panel">
              <p className="px-4 pt-3 text-xs text-text-muted">
                {`${total} ${total === 1 ? 'film' : 'films'}`}
              </p>
              <ul className="divide-y divide-divider">
                {list.map((item) => (
                  <AdditionRow key={item.tmdbId} addition={item} />
                ))}
              </ul>
              {hasMore && (
                <div className="px-4 py-3 border-t border-divider">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isFetchingMore}
                    onClick={() => void loadMore()}
                  >
                    Show more films
                  </Button>
                </div>
              )}
            </div>
          )}
        </AsyncBoundary>

        <p className="text-xs text-text-muted">
          Film themes come from{' '}
          <a
            href="https://www.themoviedb.org"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-text-secondary"
          >
            TMDB
          </a>
          . This product uses the TMDB API but is not endorsed or certified by TMDB.
        </p>
      </div>
    </AppLayout>
  );
}
