import type { Story } from '@ladle/react';
import { addition, additionTheme } from '@tests/factories/anyProgram';
import AdditionPanel from './index';

const themesNamed = (...names: string[]) =>
  names.map((name) => additionTheme({ name, held: 98, watched: 64, viewers: 8 }));

/** A film with its poster and seven themes, the strongest open on the films watched and who watched them. */
export const SevenThemes: Story = () => (
  <AdditionPanel
    addition={addition({
      title: 'Disenchanted',
      year: 2022,
      poster: 'https://image.tmdb.org/t/p/w600_and_h900_bestv2/arw2vcBveWOVZr6pxd9XTd1TdQa.jpg',
      themes: themesNamed('musical', 'princess', 'magic', 'wish', 'fairy tale', 'sequel', 'family'),
    })}
    onClose={() => {}}
  />
);
SevenThemes.meta = { mocks: 'additionsListed' };

/** A long title and long theme names wrap; nothing scrolls sideways. */
export const LongNames: Story = () => (
  <AdditionPanel
    addition={addition({
      title: 'An Extraordinarily Long Title That Keeps Going Past Any Sensible Width Of A Phone',
      themes: themesNamed(
        'independent cinema with an unusually long theme name',
        'another long theme name that must wrap rather than scroll'
      ),
    })}
    onClose={() => {}}
  />
);

/** A theme whose evidence failed to load: the failure and a retry show under the themes. */
export const EvidenceFailed: Story = () => (
  <AdditionPanel addition={addition({ themes: themesNamed('musical') })} onClose={() => {}} />
);
EvidenceFailed.meta = { mocks: 'additionEvidenceFailed' };
