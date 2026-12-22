import type { Story } from '@ladle/react';
import TitleList from './index';

export const WithOutcomes: Story = () => (
  <TitleList
    pages={{
      titles: [
        { key: 1, title: 'Alien', year: 1979, outcome: 'done' },
        { key: 2, title: 'Brazil', year: 1985, outcome: 'notDone' },
        { key: 3, title: 'Collateral', year: 2004, outcome: 'unconfirmed' },
        { key: 4, title: 'Dune', year: 2021 },
      ],
      total: 4,
      isFetchingMore: false,
      loadMore: () => {},
      refresh: () => {},
    }}
    what="titles"
    empty="No titles"
  />
);
