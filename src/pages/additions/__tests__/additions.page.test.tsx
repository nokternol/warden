import type { api } from '@app/lib/api/client';
import { ListInputSchema } from '@contract/additions';
import { contract } from '@contract/index';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addition, additionTheme } from '@tests/factories/anyProgram';
import { mockProcedure, mockProcedureFailure } from '@tests/mocks/contract';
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

/** The films' cards, in the order shown. */
function filmCards() {
  return screen.getAllByTestId(/^addition-card-/);
}

const SEERR_RECORD = { providerId: 3, provider: 'Seerr', kind: 'additions' } as const;

describe('the Additions page', () => {
  it('shows each film with its themes, in order', async () => {
    renderPage();

    await screen.findByRole('button', { name: /^Found A/ });
    expect(filmCards().map((card) => card.getAttribute('aria-label'))).toEqual([
      expect.stringMatching(/^Found A, \d{4}\. Matches musical and drama$/),
      expect.stringMatching(/^Found B, \d{4}\. Matches drama$/),
    ]);
  });

  it('opens a film to its themes, films and who watched them', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /^Found A/ }));

    const panel = screen.getByRole('dialog', { name: 'Found A' });
    const evidence = await within(panel).findByRole('region', { name: 'musical' });
    expect(within(evidence).getByText(/Musical 0/)).toBeInTheDocument();
    expect(within(evidence).getByText('Ann once')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /Open in Seerr/ })).toHaveAttribute(
      'href',
      'https://finder.invalid/movie/900'
    );
  });

  it('closes the panel and returns to the film', async () => {
    renderPage();
    const card = await screen.findByRole('button', { name: /^Found A/ });
    await userEvent.click(card);

    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(card).toHaveFocus();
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
    // A count is shown only when something was searched: none found is an answer, not searched is not.
    expect(screen.queryAllByText('0')).toHaveLength(waitingFor === null ? 1 : 0);
  });

  it('says the first search failed, not that nothing was searched', async () => {
    answerWith({
      waitingFor: 'firstRun',
      records: [{ ...SEERR_RECORD, refreshedAt: null, failedAt: 1_780_617_600, error: 'refused' }],
    });
    renderPage();

    expect(await screen.findByText('The first search failed')).toBeInTheDocument();
    expect(screen.queryByText('Not searched yet')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to System' })).toHaveAttribute('href', '/system');
  });

  it('keeps the last list and says a run failed', async () => {
    answerWith({
      data: FOUND.map((f) => ({ ...f, themes: [] })),
      total: 2,
      records: [
        {
          ...SEERR_RECORD,
          refreshedAt: 1_780_531_200,
          failedAt: 1_780_617_600,
          error: 'refused',
        },
      ],
    });
    renderPage();

    expect(await screen.findByRole('button', { name: /^Found A/ })).toBeInTheDocument();
    expect(screen.getByText(/Seerr's film search failed/)).toBeInTheDocument();
    expect(screen.getByText(/from the last search that worked/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to System' })).toHaveAttribute('href', '/system');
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

  it('asks for the films about to be seen, 48 at a time', async () => {
    const many = Array.from({ length: 1000 }, (_, i) =>
      addition({ tmdbId: 1000 + i, title: `Film ${i}` })
    );
    const asked: number[] = [];
    server.use(
      mockProcedure(contract.additions.list, ({ request }) => {
        // Parsed as the server parses it, so a page larger than the route allows is refused.
        const query = Object.fromEntries(new URL(request.url).searchParams);
        const { limit, offset } = ListInputSchema.parse(query);
        asked.push(offset);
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

    expect(await screen.findByRole('button', { name: /^Film 0,/ })).toBeInTheDocument();
    expect(screen.getByText('1,000')).toBeInTheDocument();
    expect(asked[0]).toBe(0);
    expect(asked.every((offset) => offset % 48 === 0)).toBe(true);
    expect(new Set(asked).size).toBe(asked.length);
    expect(asked.length).toBeLessThan(many.length / 48);
  });

  it('says the list could not load, and loads it when asked again', async () => {
    server.use(mockProcedureFailure(contract.additions.list, 503));
    renderPage();
    const retry = await screen.findByRole('button', { name: /retry/i });

    answerWith({ data: FOUND, total: 2 });
    await userEvent.click(retry);

    expect(await screen.findByRole('button', { name: /^Found A/ })).toBeInTheDocument();
  });
});
