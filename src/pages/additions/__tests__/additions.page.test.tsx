import type { api } from '@app/lib/api/client';
import { ListInputSchema } from '@contract/additions';
import { contract } from '@contract/index';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addition, additionTheme } from '@tests/factories/anyProgram';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import type { ReactElement } from 'react';
import { SWRConfig } from 'swr';
import { describe, expect, it } from 'vitest';
import AdditionsPage from '../index.page';

const FOUND = [
  addition({
    tmdbId: 900,
    title: 'Found A',
    year: 2001,
    link: 'https://finder.invalid/movie/900',
    themes: [additionTheme({ name: 'musical' }), additionTheme({ name: 'drama' })],
  }),
  addition({
    tmdbId: 901,
    title: 'Found B',
    year: 1999,
    link: 'https://finder.invalid/movie/901',
    themes: [additionTheme({ name: 'drama' })],
  }),
];

/** Renders the page with a fresh SWR cache, so one case's answers never reach the next. */
function renderPage(): ReturnType<typeof render> {
  const page: ReactElement = (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <AdditionsPage />
    </SWRConfig>
  );
  return render(page);
}

/** Answers the additions list with the given answer, whatever the page asks for. */
function answerWith(answer: Partial<Awaited<ReturnType<typeof api.additions.list>>>) {
  server.use(
    mockProcedure(contract.additions.list, () => ({
      data: [],
      total: 0,
      records: [],
      waitingFor: null,
      libraryVersion: 1,
      ...answer,
    }))
  );
}

/** The films' links, in the order shown. */
function filmLinks() {
  return screen.getAllByRole('link', { name: /opens in a new tab/ });
}

describe('the Additions page', () => {
  it('shows each film with its themes and a link to it, in order', async () => {
    renderPage();

    const titles = await screen.findAllByRole('link', { name: /opens in a new tab/ });
    expect(titles.map((a) => a.getAttribute('href'))).toEqual([
      'https://finder.invalid/movie/900',
      'https://finder.invalid/movie/901',
    ]);
    const first = screen.getAllByRole('listitem')[0];
    expect(within(first).getByRole('button', { name: 'musical' })).toBeInTheDocument();
  });

  it('opens a theme to its films and who watched them', async () => {
    renderPage();
    const first = (await screen.findAllByRole('listitem'))[0];

    await userEvent.click(within(first).getByRole('button', { name: 'musical' }));

    const evidence = await screen.findByRole('region', { name: 'musical' });
    expect(within(evidence).getByText(/Musical 0/)).toBeInTheDocument();
    expect(within(evidence).getByText('Ann once')).toBeInTheDocument();
  });

  it.each([
    ['play history', 'playHistory', 'No watch history to go on'],
    ['a title finder', 'titleFinder', 'Nothing to search with'],
    ['a first run', 'firstRun', 'Not searched yet'],
    ['a run that matched nothing', null, 'Nothing matches yet'],
  ] as const)('says what is missing for %s', async (_name, waitingFor, heading) => {
    answerWith({ waitingFor });
    renderPage();

    expect(await screen.findByText(heading)).toBeInTheDocument();
  });

  it('keeps the last list and says a run failed', async () => {
    answerWith({
      data: FOUND.map((f) => ({ ...f, themes: [] })),
      total: 2,
      records: [
        {
          providerId: 3,
          provider: 'Seerr',
          kind: 'additions',
          refreshedAt: 1_780_531_200,
          failedAt: 1_780_617_600,
          error: 'refused',
        },
      ],
    });
    renderPage();

    expect(await screen.findByText('Found A')).toBeInTheDocument();
    expect(screen.getByText(/failed to refresh/)).toBeInTheDocument();
  });

  it.each([
    ['a full list', FOUND, 2],
    ['an empty list', [], 0],
  ])('credits TMDB with %s', async (_name, data, total) => {
    answerWith({ data, total, waitingFor: total === 0 ? 'firstRun' : null });
    renderPage();

    const credit = await screen.findByText(/Film themes come from/);
    expect(credit).toHaveTextContent(
      'Film themes come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.'
    );
    expect(within(credit).getByRole('link', { name: 'TMDB' })).toHaveAttribute(
      'href',
      'https://www.themoviedb.org'
    );
  });

  it('shows more films when asked, until all are shown', async () => {
    const many = Array.from({ length: 250 }, (_, i) =>
      addition({
        tmdbId: 1000 + i,
        title: `Film ${i}`,
        link: `https://finder.invalid/${i}`,
        themes: [],
      })
    );
    server.use(
      mockProcedure(contract.additions.list, ({ request }) => {
        // Parsed as the server parses it, so a page larger than the route allows is refused.
        const query = Object.fromEntries(new URL(request.url).searchParams);
        const { limit, offset } = ListInputSchema.parse(query);
        return {
          data: many.slice(offset, offset + limit),
          total: many.length,
          records: [],
          waitingFor: null,
          libraryVersion: 1,
        };
      })
    );
    renderPage();
    expect(await screen.findByText('250 films')).toBeInTheDocument();
    expect(filmLinks()).toHaveLength(100);

    await userEvent.click(screen.getByRole('button', { name: 'Show more films' }));
    await waitFor(() => expect(filmLinks()).toHaveLength(200));
    await userEvent.click(screen.getByRole('button', { name: 'Show more films' }));
    await waitFor(() => expect(filmLinks()).toHaveLength(250));

    expect(new Set(filmLinks().map((link) => link.getAttribute('href'))).size).toBe(250);
    expect(screen.queryByRole('button', { name: 'Show more films' })).not.toBeInTheDocument();
  });
});
