import { contract } from '@contract/index';
import type { Filter } from '@contract/schemas';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, setupUser, waitFor } from '@tests/helpers/component';
import { mockProcedure } from '@tests/mocks/contract';
import { routerWrites, setRouterAddress } from '@tests/mocks/next/router';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it } from 'vitest';
import MediaPage from '../index.page';

const pageOf = () => ({
  items: [],
  totalCount: 0,
  libraryVersion: 1,
  page: 1,
  pageSize: 48,
  yearRange: { min: null, max: null },
  records: [],
  findings: [],
  mediaPage: 'clear' as const,
});

/** Typing into the page and the save dialog runs long when the whole suite shares the machine. */
const SAVE_FLOW_TIMEOUT = 15_000;

const Wrapper = ({ children }: { children: React.ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
);

/** Records each query the page saves, and the filters the results on screen were browsed with then. */
function recordSaves(browsed: Filter[][] = []) {
  const saved: { name: string; contentType: string; filters: Filter[]; onScreen?: Filter[] }[] = [];
  server.use(
    mockProcedure(contract.mediaQueries.create, async ({ request }) => {
      const body = (await request.json()) as (typeof saved)[number];
      saved.push({ ...body, onScreen: browsed.at(-1) });
      return {
        id: saved.length,
        name: body.name,
        contentType: body.contentType as 'movie' | 'series',
        filters: body.filters,
        health: { findings: [], queryList: 'clear' as const },
        createdAt: new Date().toISOString(),
      };
    })
  );
  return saved;
}

async function saveAs(user: ReturnType<typeof setupUser>, name: string) {
  await user.click(await screen.findByRole('button', { name: /save as query/i }));
  await user.type(screen.getByLabelText(/query name/i), name);
  await user.click(screen.getByRole('button', { name: /save query/i }));
}

describe('MediaPage — Save', () => {
  beforeEach(() => {
    setRouterAddress({}, '/media');
  });

  it(
    'saves the series filters on screen as a series query on the series tab',
    async () => {
      setRouterAddress({ tab: 'series', seriesStatus: 'ended', imdbRating: '7' });
      server.use(
        mockProcedure(contract.media.browse.movie, pageOf),
        mockProcedure(contract.media.browse.series, pageOf)
      );
      const saved = recordSaves();
      const user = setupUser();
      render(<MediaPage />, { wrapper: Wrapper });

      await saveAs(user, 'Ended');

      await waitFor(() => expect(saved).toHaveLength(1));
      expect(saved[0]).toMatchObject({
        name: 'Ended',
        contentType: 'series',
        filters: [{ ruleKey: 'seriesStatus', value: 'ended' }],
      });
    },
    SAVE_FLOW_TIMEOUT
  );

  it('saves the filters the results on screen were browsed with, even straight after a title is typed', async () => {
    setRouterAddress({ hasFile: 'true' });
    const browsed: Filter[][] = [];
    server.use(
      mockProcedure(contract.media.browse.movie, ({ request }) => {
        browsed.push(JSON.parse(new URL(request.url).searchParams.get('filters') ?? '[]'));
        return pageOf();
      })
    );
    const saved = recordSaves(browsed);
    render(<MediaPage />, { wrapper: Wrapper });
    await waitFor(() => expect(browsed).not.toHaveLength(0));
    const [title] = await screen.findAllByPlaceholderText('Filter by title…');

    // Typed and saved in one go, before typing could pause.
    fireEvent.change(title as HTMLElement, { target: { value: 'Heat' } });
    fireEvent.click(screen.getByRole('button', { name: /save as query/i }));
    fireEvent.change(screen.getByLabelText(/query name/i), { target: { value: 'H' } });
    fireEvent.click(screen.getByRole('button', { name: /save query/i }));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]?.filters).toEqual(saved[0]?.onScreen);
  });

  it('offers Save and counts the badge only for the filters applying to the tab on screen', async () => {
    setRouterAddress({ tab: 'series', imdbRatingMin: '7' });
    server.use(
      mockProcedure(contract.media.browse.movie, pageOf),
      mockProcedure(contract.media.browse.series, pageOf)
    );
    render(<MediaPage />, { wrapper: Wrapper });

    await screen.findAllByPlaceholderText('Filter by title…');
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save as query/i })).not.toBeInTheDocument();
  });

  it("clears the filters applying to the tab on screen and leaves the other tab's own filters", async () => {
    setRouterAddress({ tab: 'series', seriesStatus: 'ended', title: 'Lost', imdbRatingMin: '7' });
    server.use(
      mockProcedure(contract.media.browse.movie, pageOf),
      mockProcedure(contract.media.browse.series, pageOf)
    );
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });

    await user.click(
      (await screen.findAllByRole('button', { name: /clear all/i }))[0] as HTMLElement
    );

    await waitFor(() => expect(routerWrites()).not.toHaveLength(0));
    expect(routerWrites().at(-1)).toMatchObject({ query: { tab: 'series', imdbRatingMin: '7' } });
  });
});
