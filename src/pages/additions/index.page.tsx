import AdditionCard, { ADDITION_CONTENT_BLOCK_REM } from '@app/components/AdditionCard';
import AdditionPanel from '@app/components/AdditionPanel';
import AppLayout from '@app/components/AppLayout';
import AsOfLine from '@app/components/AsOfLine';
import { LoadError } from '@app/components/AsyncBoundary';
import CardSizeControl from '@app/components/CardSizeControl';
import EmptyState from '@app/components/EmptyState';
import SidebarNav from '@app/components/SidebarNav';
import TopBar from '@app/components/TopBar';
import { VirtualMediaGrid } from '@app/components/VirtualMediaGrid';
import { useAdditions } from '@app/hooks/useAdditions';
import { useCardDensity } from '@app/hooks/useCardDensity';
import { guardPage } from '@app/lib/utils/guardPage';
import type { Addition, WaitingFor } from '@contract/additions';
import { ListPlus } from 'lucide-react';
import type { GetServerSideProps } from 'next';
import { useCallback, useState } from 'react';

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

export default function AdditionsPage() {
  const { total, at, isLoading, error, records, waitingFor, requestKey, report, retry } =
    useAdditions();
  const [density, setDensity] = useCardDensity();
  const [opened, setOpened] = useState<Addition | null>(null);
  const close = useCallback(() => setOpened(null), []);

  return (
    <AppLayout sidebar={<SidebarNav />} topBar={<TopBar sticky title="Additions" />}>
      <div className="flex min-h-11 items-center justify-between gap-3 border-b border-border bg-surface-panel px-4 py-2 sm:px-6">
        <p role="status" className="text-xs tabular-nums text-text-muted">
          {isLoading && 'Loading films…'}
          {total !== null && (
            <>
              <span className="font-medium text-text-secondary">{total.toLocaleString()}</span>{' '}
              {total === 1 ? 'film' : 'films'}
            </>
          )}
        </p>
        <CardSizeControl density={density} onChange={setDensity} />
      </div>

      <div className="space-y-4 p-3 sm:p-6">
        <div className="space-y-1">
          <p className="max-w-prose text-sm text-text-secondary">
            Films you don't have that share themes with what your viewers watch most, strongest
            match first.
          </p>
          <p className="max-w-prose text-xs text-text-muted">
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
        {records && records.length > 0 && <AsOfLine records={records} />}
        {error !== undefined && <LoadError what="additions" onRetry={retry} />}

        {/* A first page that failed shows its error alone, without placeholders. */}
        {!(total === null && error !== undefined) && (
          <VirtualMediaGrid
            total={total}
            at={at}
            shown
            requestKey={requestKey}
            report={report}
            density={density}
            contentBlockRem={ADDITION_CONTENT_BLOCK_REM}
            renderItem={(addition: Addition) => (
              <AdditionCard
                key={addition.tmdbId}
                addition={addition}
                onOpen={() => setOpened(addition)}
              />
            )}
          />
        )}
        {total === 0 && error === undefined && (
          <EmptyState
            icon={<ListPlus size={28} strokeWidth={1.25} aria-hidden="true" />}
            {...emptyStateFor(waitingFor)}
          />
        )}
      </div>
      <AdditionPanel addition={opened} onClose={close} />
    </AppLayout>
  );
}
