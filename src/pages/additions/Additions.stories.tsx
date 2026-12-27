import type { Story } from '@ladle/react';
import AdditionsPage from './index.page';

/** A long list whose last search failed: the films stay, and the line above says what failed. */
export const Listed: Story = () => <AdditionsPage />;
Listed.meta = { mocks: 'additionsListed' };

/** Nothing to list because Warden has not searched yet: the page says what to do next. */
export const NotSearchedYet: Story = () => <AdditionsPage />;
NotSearchedYet.meta = { mocks: 'additionsNotSearched' };
