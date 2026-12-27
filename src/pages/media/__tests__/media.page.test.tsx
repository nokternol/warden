import { contract } from '@contract/index';
import type { MediaSourceDescriptor } from '@contract/media';
import type { ProviderTypeDescriptor } from '@contract/providers';
import '@testing-library/jest-dom/vitest';
import {
  managedMoviePage,
  managedSeriesPage,
  mediaSourceDescriptor,
  providerTypeDescriptor,
  readinessFinding,
  refreshRecord,
} from '@tests/factories/anyProgram';
import { fireEvent, render, screen, setupUser, waitFor } from '@tests/helpers/component';
import { mockProcedure, mockProcedureFailure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { describe, expect, it, vi } from 'vitest';
import MediaPage from '../index.page';

vi.mock('@contract/scope', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@contract/scope')>();
  return {
    ...actual,
    scope: { deferred: { ...actual.scope.deferred, sections: [] } },
  };
});

// Isolate SWR cache per test
const Wrapper = ({ children }: { children: React.ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
);

describe('MediaPage', () => {
  it('renders the page title', () => {
    render(<MediaPage />, { wrapper: Wrapper });
    expect(screen.getByRole('heading', { level: 1, name: 'Media' })).toBeInTheDocument();
  });

  it('renders AppLayout with sidebar', () => {
    const { container } = render(<MediaPage />, { wrapper: Wrapper });
    expect(container.querySelector('aside')).toBeInTheDocument();
  });

  it('shows skeleton cards while both sections are loading', () => {
    render(<MediaPage />, { wrapper: Wrapper });
    // VirtualMediaGrid renders skeletonCount (48) cards per section while isLoading
    const skeletons = screen.getAllByTestId('media-card-skeleton');
    expect(skeletons.length).toBeGreaterThanOrEqual(48);
  });

  it('shows movie titles after loading', async () => {
    render(<MediaPage />, { wrapper: Wrapper });
    await waitFor(() => {
      expect(screen.getByText('Movie 1')).toBeInTheDocument();
    });
  });

  it('shows series titles after loading', async () => {
    render(<MediaPage />, { wrapper: Wrapper });
    fireEvent.click(await screen.findByRole('tab', { name: /series/i }));
    await waitFor(() => {
      expect(screen.getByText('Breaking Bad')).toBeInTheDocument();
    });
  });

  it('keeps the page as it was when a refresh on reconnecting fails', async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <MediaPage />
      </SWRConfig>
    );
    await screen.findByText('Movie 1');
    await screen.findByRole('button', { name: /add filter/i });
    const failed: string[] = [];
    const refuse = ({ request }: { request: Request }) => {
      failed.push(new URL(request.url).pathname);
    };
    server.events.on('request:start', refuse);
    server.use(
      mockProcedureFailure(contract.media.sources, 503),
      mockProcedureFailure(contract.media.rules, 503)
    );

    window.dispatchEvent(new Event('online'));

    await waitFor(() =>
      expect(failed).toEqual(expect.arrayContaining(['/api/media/sources', '/api/rules']))
    );
    // The answers are read before the page is looked at, or a late alert would go unseen.
    await new Promise((resolve) => setTimeout(resolve, 100));
    server.events.removeListener('request:start', refuse);
    expect(screen.queryByText(/couldn't load/i)).not.toBeInTheDocument();
    expect(screen.getByText('Movie 1')).toBeInTheDocument();
  });

  it('opens RatingsPanel when a movie card is clicked', async () => {
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });
    await waitFor(() => expect(screen.getByText('Movie 1')).toBeInTheDocument());
    await user.click(screen.getByTestId('media-card-movie-1'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('shows empty library message on movies tab when movies API returns empty', async () => {
    server.use(
      mockProcedure(contract.media.browse.movie, () => managedMoviePage()),
      mockProcedure(contract.media.browse.series, () => managedSeriesPage())
    );
    render(<MediaPage />, { wrapper: Wrapper });
    // Active tab defaults to 'movies'; default provider mock has RADARR active
    await waitFor(() => {
      expect(screen.getByText(/your movie library is empty/i)).toBeInTheDocument();
    });
  });

  it('derives empty-state gating and provider name from the ownership projection', async () => {
    // Settings still report an active RADARR — the projection, not the client's
    // own provider-type constant, must decide the empty state and its copy.
    server.use(
      mockProcedure(contract.media.sources, (): MediaSourceDescriptor[] => [
        mediaSourceDescriptor({ contentType: 'movie', ownerType: 'JELLYFIN', configured: false }),
        mediaSourceDescriptor({ contentType: 'series', ownerType: 'SONARR', configured: false }),
      ]),
      mockProcedure(contract.media.browse.movie, () => managedMoviePage())
    );
    render(<MediaPage />, { wrapper: Wrapper });
    await waitFor(() => {
      expect(screen.getByText(/no jellyfin connection configured/i)).toBeInTheDocument();
    });
  });

  it('shows no-provider message on movies tab when the movie owner is not configured', async () => {
    server.use(
      mockProcedure(contract.media.sources, (): MediaSourceDescriptor[] => [
        mediaSourceDescriptor({ contentType: 'movie', ownerType: 'RADARR', configured: false }),
        mediaSourceDescriptor({ contentType: 'series', ownerType: 'SONARR', configured: false }),
      ]),
      mockProcedure(contract.media.browse.movie, () => managedMoviePage())
    );
    render(<MediaPage />, { wrapper: Wrapper });
    await waitFor(() => {
      expect(screen.getByText(/no radarr connection configured/i)).toBeInTheDocument();
    });
  });

  it("names the source owner by its type's served label", async () => {
    server.use(
      mockProcedure(contract.media.sources, (): MediaSourceDescriptor[] => [
        mediaSourceDescriptor({ contentType: 'movie', ownerType: 'RADARR', configured: false }),
        mediaSourceDescriptor({ contentType: 'series', ownerType: 'SONARR', configured: false }),
      ]),
      mockProcedure(contract.media.browse.movie, () => managedMoviePage()),
      mockProcedure(contract.providers.types, (): ProviderTypeDescriptor[] => [
        providerTypeDescriptor({ type: 'RADARR', label: 'Radarr 4K', apiPath: '/api/v3' }),
      ])
    );
    render(<MediaPage />, { wrapper: Wrapper });
    await waitFor(() => {
      expect(screen.queryByText(/no radarr 4k connection configured/i)).toBeInTheDocument();
    });
  });
});

describe('MediaPage sort direction', () => {
  it('names the direction a click on the control will apply', async () => {
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });

    await user.click(screen.getAllByRole('button', { name: 'Sort descending' })[0]);

    expect(await screen.findAllByRole('button', { name: 'Sort ascending' })).not.toHaveLength(0);
  });
});

describe('MediaPage save confirmation', () => {
  it('confirms a saved query until the filters change', async () => {
    const user = setupUser();
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <MediaPage />
      </SWRConfig>
    );
    const title = await screen.findAllByPlaceholderText('Filter by title…');
    await user.type(title[0] as HTMLElement, 'a');
    await user.click(await screen.findByRole('button', { name: 'Save as query' }));
    await user.type(screen.getByPlaceholderText('e.g. Unwatched 4K movies'), 'Mine');
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Saved query Mine.')).toBeInTheDocument();
    await user.type(title[0] as HTMLElement, 'b');
    await waitFor(() => expect(screen.queryByText('Saved query Mine.')).not.toBeInTheDocument());
  });
});

describe('MediaPage heading order', () => {
  it('names each tab panel with a level 2 heading, so title headings do not skip a level', async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <MediaPage />
      </SWRConfig>
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Media' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'Movies' })).toBeInTheDocument();
  });
});

describe('MediaPage filter readiness', () => {
  it("shows findings in their own notice, apart from the copy's As of line", async () => {
    server.use(
      mockProcedure(contract.media.browse.movie, () =>
        managedMoviePage({
          records: [
            refreshRecord({
              providerId: 1,
              provider: 'Radarr Main',
              refreshedAt: 1_794_000_000,
              failedAt: 1_794_003_600,
              error: "Couldn't be reached: timed out",
            }),
          ],
          findings: [
            readinessFinding({
              id: 'no-provider::watched',
              kind: 'no-provider',
              ruleKey: 'watched',
              providerIds: [],
              message:
                'Watched filter needs a Plex, Jellyfin or Tautulli provider, and none is active',
              clears: 'Activate a Plex, Jellyfin or Tautulli provider.',
            }),
          ],
          mediaPage: 'warns',
        })
      )
    );
    render(<MediaPage />, { wrapper: Wrapper });

    const notice = await screen.findByRole('status', { name: 'Filter warnings' });
    expect(notice).toHaveTextContent('Watched filter needs a Plex, Jellyfin or Tautulli provider');
    const asOf = screen
      .getAllByRole('status', { name: 'How current this is' })
      .map((line) => line.textContent)
      .join('\n');
    expect(asOf).toContain('Radarr Main');
    expect(asOf).not.toContain('Watched');
  });
});
