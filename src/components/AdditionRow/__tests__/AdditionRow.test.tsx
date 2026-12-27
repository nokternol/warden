import type { Addition } from '@contract/additions';
import { contract } from '@contract/index';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addition, additionTheme, themeEvidence } from '@tests/factories/anyProgram';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { describe, expect, it } from 'vitest';
import AdditionRow from '../index';

/** A row in a list, as the page renders it. */
function renderRow(item: Addition) {
  return render(
    <ul>
      <AdditionRow addition={item} />
    </ul>
  );
}

const ANN = { viewer: 'Ann', plays: 1 };
const BEN = { viewer: 'Ben', plays: 1 };

const THEMES = ['musical', 'drama', 'family', 'war', 'comedy', 'romance', 'thriller'].map((name) =>
  additionTheme({ name })
);

describe('AdditionRow', () => {
  it('shows four themes until asked for the rest', async () => {
    renderRow(addition({ title: 'Found A', themes: THEMES }));

    const themeButtons = screen.getAllByRole('button', { expanded: false });
    expect(themeButtons.map((b) => b.textContent)).toEqual(['musical', 'drama', 'family', 'war']);
    expect(screen.getByRole('button', { name: 'Show 3 more' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Show 3 more' }));
    expect(screen.getByRole('button', { name: 'thriller' })).toBeInTheDocument();
  });

  it('opens one theme at a time', async () => {
    renderRow(addition({ title: 'Found A', themes: THEMES.slice(0, 2) }));

    await userEvent.click(screen.getByRole('button', { name: 'musical' }));
    expect(screen.getByRole('button', { name: 'musical' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );

    await userEvent.click(screen.getByRole('button', { name: 'drama' }));
    expect(screen.getByRole('button', { name: 'musical' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    expect(screen.getByRole('button', { name: 'drama' })).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'drama' }));
    expect(screen.getByRole('button', { name: 'drama' })).toHaveAttribute('aria-expanded', 'false');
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
    renderRow(addition({ title: 'Found A', themes: [additionTheme({ name: 'silent' })] }));
    await userEvent.click(screen.getByRole('button', { name: 'silent' }));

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
      render(
        <SWRConfig value={{ provider: () => new Map() }}>
          <AdditionRow addition={addition({ themes: [additionTheme(counts)] })} />
        </SWRConfig>
      );

      await userEvent.click(screen.getByRole('button', { name: 'musical' }));

      expect(await screen.findByText(sentence)).toBeInTheDocument();
    }
  );
});
