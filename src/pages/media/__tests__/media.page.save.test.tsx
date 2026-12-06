import type { Filter } from '@app/hooks/useMediaQueries';
import { contract } from '@contract/index';
import '@testing-library/jest-dom/vitest';
import { render, screen, setupUser, waitFor } from '@tests/helpers/component';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MediaPage from '../index.page';

const router = vi.hoisted(() => ({ query: {} as Record<string, string> }));

vi.mock('next/router', () => ({
  useRouter: () => ({
    query: router.query,
    pathname: '/media',
    replace: vi.fn().mockResolvedValue(true),
    isReady: true,
  }),
}));

const pageOf = () => ({
  items: [],
  totalCount: 0,
  page: 1,
  pageSize: 48,
  yearRange: { min: null, max: null },
  records: [],
  findings: [],
  mediaPage: 'clear' as const,
});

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
    router.query = {};
  });

  it('saves the series filters on screen as a series query on the series tab', async () => {
    router.query = { tab: 'series', seriesStatus: 'ended', imdbRating: '7' };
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
  });
});
