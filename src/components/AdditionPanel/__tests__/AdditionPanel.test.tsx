import type { Addition } from '@contract/additions';
import { contract } from '@contract/index';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addition, additionTheme, themeEvidence } from '@tests/factories/anyProgram';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { describe, expect, it } from 'vitest';
import AdditionPanel from '../index';

/** The panel open on a film, with a fresh cache so one case's evidence never reaches the next. */
function renderPanel(item: Addition) {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <AdditionPanel addition={item} onClose={() => {}} />
    </SWRConfig>
  );
}

const ANN = { viewer: 'Ann', plays: 1 };
const BEN = { viewer: 'Ben', plays: 1 };

const THEMES = ['musical', 'drama', 'family', 'war', 'comedy', 'romance', 'thriller'].map((name) =>
  additionTheme({ name })
);

describe('AdditionPanel', () => {
  it('opens on the strongest theme, and one theme at a time', async () => {
    renderPanel(addition({ title: 'Found A', themes: THEMES }));
    const theme = (name: string) => screen.getByRole('button', { name });

    expect(theme('musical')).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByRole('region', { name: 'musical' })).toBeInTheDocument();
    expect(theme('thriller')).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(theme('drama'));
    expect(theme('musical')).toHaveAttribute('aria-expanded', 'false');
    expect(await screen.findByRole('region', { name: 'drama' })).toBeInTheDocument();

    await userEvent.click(theme('drama'));
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('links to the film in the service that found it', () => {
    renderPanel(addition({ finder: 'Seerr', link: 'https://finder.invalid/movie/9' }));

    expect(screen.getByRole('link', { name: /Open in Seerr/ })).toHaveAttribute(
      'href',
      'https://finder.invalid/movie/9'
    );
  });

  it('says a film was watched when no viewer is named', async () => {
    server.use(
      mockProcedure(contract.additions.theme, () =>
        themeEvidence({
          name: 'silent',
          titles: [{ title: 'Silent Film', playCount: 1, viewers: [] }],
        })
      )
    );
    renderPanel(addition({ title: 'Found A', themes: [additionTheme({ name: 'silent' })] }));

    const evidence = await screen.findByRole('region', { name: 'silent' });
    expect(within(evidence).getByText('Watched once')).toBeInTheDocument();
  });

  it.each([
    ['one viewer', 1, 1, [ANN], 1, '1 of your 1 musical film watched, by 1 viewer.'],
    [
      'several viewers',
      98,
      64,
      [ANN, BEN],
      2,
      '64 of your 98 musical films watched, by 2 viewers.',
    ],
    ['plays nobody is named for', 98, 64, [], 1, '64 of your 98 musical films watched.'],
  ])(
    'says how much of a theme is watched, by %s',
    async (_name, held, watched, viewers, count, sentence) => {
      const counts = { name: 'musical', held, watched, viewers: count };
      server.use(
        mockProcedure(contract.additions.theme, () =>
          themeEvidence({
            ...counts,
            titles: [{ title: 'Encanto', playCount: viewers.length || 2, viewers }],
          })
        )
      );
      renderPanel(addition({ themes: [additionTheme(counts)] }));

      expect(await screen.findByText(sentence)).toBeInTheDocument();
    }
  );
});
