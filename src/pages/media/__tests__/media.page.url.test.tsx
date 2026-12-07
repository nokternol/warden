import { contract } from '@contract/index';
import type { Filter } from '@contract/schemas';
import '@testing-library/jest-dom/vitest';
import { act, render, screen, setupUser, userEvent, waitFor } from '@tests/helpers/component';
import { mockProcedure } from '@tests/mocks/contract';
import { MOCK_RULES } from '@tests/mocks/handlers/media';
import {
  holdRouterWrites,
  routerWrites,
  setLateRouterWrites,
  setRouterAddress,
} from '@tests/mocks/next/router';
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

/** The query of the last address the page wrote. */
function lastWrittenQuery() {
  const write = routerWrites().at(-1);
  return typeof write === 'object' ? write.query : undefined;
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

  it('changes a filter covering both tabs on both, and the address bar holds the new value', async () => {
    setRouterAddress({}, '/media');
    const series = recordBrowses('series');
    recordBrowses('movie');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });

    await user.click(
      (await screen.findAllByRole('button', { name: /add filter/i }))[0] as HTMLElement
    );
    await user.click(screen.getByRole('option', { name: /has file/i }));
    await user.click(screen.getByRole('button', { name: /downloaded/i }));

    await waitFor(() => expect(lastWrittenQuery()).toMatchObject({ hasFile: 'true' }));
    await waitFor(() =>
      expect(series.at(-1)?.filters).toContainEqual({ ruleKey: 'hasFile', value: 'true' })
    );
  });

  it('shows the filters and title a link names when it is followed while the page is open', async () => {
    setRouterAddress({}, '/media');
    const movies = recordBrowses('movie');
    recordBrowses('series');
    render(<MediaPage />, { wrapper: Wrapper });
    await screen.findAllByPlaceholderText('Filter by title…');

    act(() => setRouterAddress({ title: 'Lost', hasFile: 'true' }, '/media'));

    await waitFor(() =>
      expect(screen.getAllByPlaceholderText('Filter by title…')[0]).toHaveValue('Lost')
    );
    await waitFor(() =>
      expect(movies.at(-1)?.filters).toEqual(
        expect.arrayContaining([
          { ruleKey: 'title', value: 'Lost' },
          { ruleKey: 'hasFile', value: 'true' },
        ])
      )
    );
  });

  it('shows the tab the address bar names, also when it changes while the page is open', async () => {
    setRouterAddress({ tab: 'series' }, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    render(<MediaPage />, { wrapper: Wrapper });
    expect(await screen.findByRole('tab', { name: /series/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    act(() => setRouterAddress({}, '/media'));

    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /movies/i })).toHaveAttribute('aria-selected', 'true')
    );
  });

  it('browses nothing until the served rules have loaded', async () => {
    let serveRules = () => {};
    const rulesServed = new Promise<void>((resolve) => {
      serveRules = resolve;
    });
    server.use(
      mockProcedure(contract.media.rules, async () => {
        await rulesServed;
        return MOCK_RULES;
      })
    );
    setRouterAddress({ hasFile: 'true' }, '/media');
    const movies = recordBrowses('movie');
    const series = recordBrowses('series');
    render(<MediaPage />, { wrapper: Wrapper });
    await screen.findByRole('tab', { name: /movies/i });
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect([...movies, ...series]).toEqual([]);

    serveRules();
    await waitFor(() =>
      expect(movies.at(-1)?.filters).toContainEqual({ ruleKey: 'hasFile', value: 'true' })
    );
  });

  it('searches by a title once typing pauses, not on every key', async () => {
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });
    const [title] = await screen.findAllByPlaceholderText('Filter by title…');

    await user.type(title as HTMLElement, 'Heat');

    await waitFor(() => expect(lastWrittenQuery()).toMatchObject({ title: 'Heat' }));
    const titleWrites = routerWrites().filter(
      (write) => typeof write === 'object' && write.query?.title !== undefined
    );
    expect(titleWrites).toHaveLength(1);
  });

  it('keeps every character typed, in order, even when the address bar updates late', async () => {
    setLateRouterWrites(true);
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    // Keys arrive with no pause between them, faster than a late write lands.
    const user = userEvent.setup({ delay: null });
    render(<MediaPage />, { wrapper: Wrapper });
    const [title] = await screen.findAllByPlaceholderText('Filter by title…');

    await user.type(title as HTMLElement, 'The');
    await waitFor(() => expect(routerWrites()).not.toHaveLength(0));
    await user.type(title as HTMLElement, ' Matrix');

    await waitFor(() => expect(lastWrittenQuery()).toMatchObject({ title: 'The Matrix' }));
    await waitFor(() => expect(title).toHaveValue('The Matrix'));
  });

  it('keeps both a typed title and a filter clicked before the title reached the address bar', async () => {
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });
    await user.click(
      (await screen.findAllByRole('button', { name: /add filter/i }))[0] as HTMLElement
    );
    await user.click(screen.getByRole('option', { name: /has file/i }));
    const [title] = screen.getAllByPlaceholderText('Filter by title…');

    const release = holdRouterWrites();
    await user.type(title as HTMLElement, 'Heat');
    await waitFor(() => expect(routerWrites().at(-1)).toMatchObject({ query: { title: 'Heat' } }));
    await user.click(screen.getByRole('button', { name: /downloaded/i }));
    act(release);

    await waitFor(() =>
      expect(lastWrittenQuery()).toMatchObject({ title: 'Heat', hasFile: 'true' })
    );
    expect(title).toHaveValue('Heat');
  });

  it('shows the title again in the title box after Clear, then Back', async () => {
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });
    const [title] = await screen.findAllByPlaceholderText('Filter by title…');
    await user.type(title as HTMLElement, 'Lost');
    await waitFor(() => expect(lastWrittenQuery()).toMatchObject({ title: 'Lost' }));

    await user.click(
      (await screen.findAllByRole('button', { name: /clear all/i }))[0] as HTMLElement
    );
    await waitFor(() => expect(title).toHaveValue(''));
    act(() => setRouterAddress({ title: 'Lost' }, '/media'));

    await waitFor(() => expect(title).toHaveValue('Lost'));
  });

  it('shows titles in the default order when the address bar names an unknown sort', async () => {
    setRouterAddress({ movieSort: 'rating_desc' }, '/media');
    const movies = recordBrowses('movie');
    recordBrowses('series');
    render(<MediaPage />, { wrapper: Wrapper });

    await waitFor(() => expect(movies.at(-1)?.sort).toBe('title_asc'));
    expect(screen.getAllByRole('button', { name: 'Sort by' })[0]).toHaveTextContent('Title');
  });
});
