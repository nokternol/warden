import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import TitleList from '../index';

const pages = {
  titles: [
    { key: 1, title: 'Alien', year: 1979, outcome: 'done' as const },
    { key: 2, title: 'Brazil', year: 1985, outcome: 'notDone' as const },
    { key: 3, title: 'Collateral', year: 2004, outcome: 'unconfirmed' as const },
    { key: 4, title: 'Dune', year: 2021 },
  ],
  total: 4,
  isFetchingMore: false,
  loadMore: () => {},
  refresh: () => {},
};

const rowOf = (title: string) => screen.getByText(title).closest('li') as HTMLElement;

describe('TitleList', () => {
  it('marks a title that was not done or not confirmed, and no other', () => {
    render(<TitleList pages={pages} what="titles" empty="No titles" />);

    expect(within(rowOf('Brazil')).getByText('Not done')).toBeInTheDocument();
    expect(within(rowOf('Collateral')).getByText('Not confirmed')).toBeInTheDocument();
    expect(within(rowOf('Alien')).queryByText(/not done|not confirmed/i)).toBeNull();
    expect(within(rowOf('Dune')).queryByText(/not done|not confirmed/i)).toBeNull();
  });
});
