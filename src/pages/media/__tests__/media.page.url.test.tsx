import { contract } from '@contract/index';
import type { MediaRuleDescriptor } from '@contract/media';
import { DataTypes, type Filter, RuleKeys } from '@contract/schemas';
import '@testing-library/jest-dom/vitest';
import { managedMoviePage } from '@tests/factories/anyProgram';
import { act, render, screen, setupUser, userEvent, waitFor } from '@tests/helpers/component';
import { mockProcedure } from '@tests/mocks/contract';
import { MOCK_RULES } from '@tests/mocks/handlers/media';
import {
  holdRouterWrites,
  routerWrites,
  setLateRouterWrites,
  setRouterAddress,
  startLeaving,
} from '@tests/mocks/next/router';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { describe, expect, it } from 'vitest';
import MediaPage from '../index.page';

/** An empty page that any content type's browse procedure can answer. */
const pageOf = () => ({ ...managedMoviePage(), items: [] });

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
      expect(series.at(-1)?.filters).toContainEqual({
        ruleKey: RuleKeys.hasFile,
        dataType: DataTypes.boolean,
        value: true,
      })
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
          { ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'Lost' },
          { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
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
      expect(movies.at(-1)?.filters).toContainEqual({
        ruleKey: RuleKeys.hasFile,
        dataType: DataTypes.boolean,
        value: true,
      })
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

  it('leaves a title still waiting for the typing pause out of the address bar after Clear all', async () => {
    setRouterAddress({ hasFile: 'true' }, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = userEvent.setup({ delay: null });
    render(<MediaPage />, { wrapper: Wrapper });
    const [title] = await screen.findAllByPlaceholderText('Filter by title…');

    await user.type(title as HTMLElement, 'Heat');
    await user.click(
      (await screen.findAllByRole('button', { name: /clear all/i }))[0] as HTMLElement
    );
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(lastWrittenQuery()).not.toHaveProperty('title');
    expect(lastWrittenQuery()).not.toHaveProperty('hasFile');
    expect(title).toHaveValue('');
  });

  it('builds a sort change after Back on the address Back showed', async () => {
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });
    await user.click(
      (await screen.findAllByRole('button', { name: /add filter/i }))[0] as HTMLElement
    );
    await user.click(screen.getByRole('option', { name: /has file/i }));
    await user.click(screen.getByRole('button', { name: /downloaded/i }));
    await waitFor(() => expect(lastWrittenQuery()).toMatchObject({ hasFile: 'true' }));

    act(() => setRouterAddress({}, '/media'));
    await user.click(
      screen.getAllByRole('button', { name: /^sort (ascending|descending)$/i })[0] as HTMLElement
    );

    await waitFor(() => expect(lastWrittenQuery()).toHaveProperty('movieSort'));
    expect(lastWrittenQuery()).not.toHaveProperty('hasFile');
  });

  it('builds the next change on the address Back showed, when Back overtakes a write on its way', async () => {
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });
    await user.click(
      (await screen.findAllByRole('button', { name: /add filter/i }))[0] as HTMLElement
    );
    await user.click(screen.getByRole('option', { name: /has file/i }));

    const release = holdRouterWrites();
    await user.click(screen.getByRole('button', { name: /downloaded/i }));
    act(() => setRouterAddress({}, '/media'));
    act(release);
    await user.click(
      screen.getAllByRole('button', { name: /^sort (ascending|descending)$/i })[0] as HTMLElement
    );

    await waitFor(() => expect(lastWrittenQuery()).toHaveProperty('movieSort'));
    expect(lastWrittenQuery()).not.toHaveProperty('hasFile');
  });

  it('keeps the address a link showed when it is followed while a typed title waits for the pause', async () => {
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = userEvent.setup({ delay: null });
    render(<MediaPage />, { wrapper: Wrapper });
    const [title] = await screen.findAllByPlaceholderText('Filter by title…');

    await user.type(title as HTMLElement, 'Heat');
    act(() => setRouterAddress({ hasFile: 'true' }, '/media'));
    await new Promise((resolve) => setTimeout(resolve, 400));

    const titleWrites = routerWrites().filter(
      (write) => typeof write === 'object' && write.query?.title !== undefined
    );
    expect(titleWrites).toHaveLength(0);
    expect(title).toHaveValue('');
  });

  it('writes a year typed in the mobile year box once typing pauses, not on every key', async () => {
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });
    await user.click(await screen.findByRole('button', { name: /^filters/i }));

    await user.type(screen.getByLabelText('From'), '1999');

    await waitFor(() => expect(lastWrittenQuery()).toMatchObject({ yearMin: '1999' }));
    const yearWrites = routerWrites().filter(
      (write) => typeof write === 'object' && write.query?.yearMin !== undefined
    );
    expect(yearWrites).toHaveLength(1);
  });

  it('writes text typed in a free-text filter box once typing pauses, not on every key', async () => {
    const freeText: MediaRuleDescriptor = {
      key: RuleKeys.radarrStatus,
      label: 'Path',
      contentTypes: ['movie'],
      suppliedFor: ['movie'],
      dataType: 'string',
      group: 'File',
    };
    server.use(mockProcedure(contract.media.rules, () => [...MOCK_RULES, freeText]));
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });
    await user.click(
      (await screen.findAllByRole('button', { name: /add filter/i }))[0] as HTMLElement
    );
    await user.click(screen.getByRole('option', { name: /^path$/i }));

    await user.type(screen.getByRole('textbox', { name: 'Path' }), 'films');

    await waitFor(() => expect(lastWrittenQuery()).toMatchObject({ radarrStatus: 'films' }));
    const pathWrites = routerWrites().filter(
      (write) => typeof write === 'object' && write.query?.radarrStatus !== undefined
    );
    expect(pathWrites).toHaveLength(1);
  });

  it('keeps both years when To is set before the From written just before it reaches the address bar', async () => {
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });
    await user.click(await screen.findByRole('button', { name: /^filters/i }));

    const release = holdRouterWrites();
    await user.type(screen.getByLabelText('From'), '1999');
    await waitFor(() => expect(lastWrittenQuery()).toMatchObject({ yearMin: '1999' }));
    await user.type(screen.getByLabelText('To'), '2005');
    await new Promise((resolve) => setTimeout(resolve, 400));
    act(release);

    await waitFor(() =>
      expect(lastWrittenQuery()).toMatchObject({ yearMin: '1999', yearMax: '2005' })
    );
  });

  it('keeps every digit typed in a year box, in order, even when the address bar updates late', async () => {
    setLateRouterWrites(true);
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = userEvent.setup({ delay: null });
    render(<MediaPage />, { wrapper: Wrapper });
    await user.click(await screen.findByRole('button', { name: /^filters/i }));
    const from = screen.getByLabelText('From');

    await user.type(from, '19');
    await waitFor(() => expect(routerWrites()).not.toHaveLength(0));
    await user.type(from, '99');

    await waitFor(() => expect(lastWrittenQuery()).toMatchObject({ yearMin: '1999' }));
    await waitFor(() => expect(from).toHaveValue(1999));
  });

  it('keeps the filters in the address bar when the tab changes before the rules load', async () => {
    server.use(mockProcedure(contract.media.rules, () => new Promise<never>(() => {})));
    setRouterAddress({ hasFile: 'true' }, '/media');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });

    await user.click(await screen.findByRole('tab', { name: /series/i }));

    await waitFor(() => expect(lastWrittenQuery()).toMatchObject({ tab: 'series' }));
    expect(lastWrittenQuery()).toMatchObject({ hasFile: 'true' });
  });

  it('keeps the filters in the address bar when the sort changes before the rules load', async () => {
    server.use(mockProcedure(contract.media.rules, () => new Promise<never>(() => {})));
    setRouterAddress({ hasFile: 'true' }, '/media');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });

    await user.click(
      (
        await screen.findAllByRole('button', { name: /^sort (ascending|descending)$/i })
      )[0] as HTMLElement
    );

    await waitFor(() => expect(lastWrittenQuery()).toHaveProperty('movieSort'));
    expect(lastWrittenQuery()).toMatchObject({ hasFile: 'true' });
  });

  it('keeps both years when To is typed before the typing pause after From ends', async () => {
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = userEvent.setup({ delay: null });
    render(<MediaPage />, { wrapper: Wrapper });
    await user.click(await screen.findByRole('button', { name: /^filters/i }));

    await user.type(screen.getByLabelText('From'), '1999');
    await user.type(screen.getByLabelText('To'), '2005');

    await waitFor(() =>
      expect(lastWrittenQuery()).toMatchObject({ yearMin: '1999', yearMax: '2005' })
    );
    expect(screen.getByLabelText('From')).toHaveValue(1999);
  });

  it('does not write a title still waiting for the typing pause once the owner leaves the page', async () => {
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = userEvent.setup({ delay: null });
    render(<MediaPage />, { wrapper: Wrapper });
    const [title] = await screen.findAllByPlaceholderText('Filter by title…');

    await user.type(title as HTMLElement, 'Heat');
    act(() => startLeaving('/automations'));
    await new Promise((resolve) => setTimeout(resolve, 400));

    const titleWrites = routerWrites().filter(
      (write) => typeof write === 'object' && write.query?.title !== undefined
    );
    expect(titleWrites).toHaveLength(0);
  });

  it('drops a parameter naming no offered rule from the address bar on the next change once the rules have loaded', async () => {
    setRouterAddress({ hasFile: 'true', retired: 'yes' }, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = setupUser();
    render(<MediaPage />, { wrapper: Wrapper });

    await user.click(
      (await screen.findAllByRole('button', { name: /clear all/i }))[0] as HTMLElement
    );

    await waitFor(() => expect(lastWrittenQuery()).not.toHaveProperty('hasFile'));
    expect(lastWrittenQuery()).not.toHaveProperty('retired');
  });

  it('marks the results as updating while a typed title waits to be searched', async () => {
    setRouterAddress({}, '/media');
    recordBrowses('movie');
    recordBrowses('series');
    const user = userEvent.setup({ delay: null });
    render(<MediaPage />, { wrapper: Wrapper });
    const [title] = await screen.findAllByPlaceholderText('Filter by title…');

    await user.type(title as HTMLElement, 'Heat');

    expect(screen.getAllByText('Updating results…')).not.toHaveLength(0);
    await waitFor(() => expect(lastWrittenQuery()).toMatchObject({ title: 'Heat' }));
    await waitFor(() => expect(screen.queryByText('Updating results…')).not.toBeInTheDocument());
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
