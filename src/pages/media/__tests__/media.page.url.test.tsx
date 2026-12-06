import type { Filter } from '@app/hooks/useMediaQueries';
import { contract } from '@contract/index';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@tests/helpers/component';
import { mockProcedure } from '@tests/mocks/contract';
import { setRouterAddress } from '@tests/mocks/next/router';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { describe, expect, it } from 'vitest';
import MediaPage from '../index.page';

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

/** Records each browse request of one content type: its filters and sort. */
function recordBrowses(contentType: 'movie' | 'series') {
  const browsed: { filters: Filter[]; sort: string | null }[] = [];
  server.use(
    mockProcedure(contract.media.browse[contentType], ({ request }) => {
      const params = new URL(request.url).searchParams;
      browsed.push({
        filters: JSON.parse(params.get('filters') ?? '[]') as Filter[],
        sort: params.get('sort'),
      });
      return pageOf();
    })
  );
  return browsed;
}

describe('MediaPage — the address bar', () => {
  it('orders the results by the sort the address bar names, and shows it in the sort control', async () => {
    setRouterAddress({ movieSort: 'year_desc' }, '/media');
    const movies = recordBrowses('movie');
    render(<MediaPage />, { wrapper: Wrapper });

    await waitFor(() => expect(movies.at(-1)?.sort).toBe('year_desc'));
    expect(screen.getAllByRole('button', { name: 'Sort by' })[0]).toHaveTextContent('Year');
    expect(screen.getAllByRole('button', { name: 'Sort ascending' })).not.toHaveLength(0);
  });
});
