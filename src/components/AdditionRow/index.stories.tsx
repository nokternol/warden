import type { Story } from '@ladle/react';
import { addition, additionTheme } from '@tests/factories/anyProgram';
import AdditionRow from './index';

/** Rows sit in a list, as the page shows them. */
const Frame = ({ children }: { children: React.ReactNode }) => (
  <div className="max-w-2xl bg-surface-panel">
    <ul className="divide-y divide-divider">{children}</ul>
  </div>
);

const TWO_THEMES = ['musical', 'drama'].map((name) => additionTheme({ name }));
const SEVEN_THEMES = ['musical', 'drama', 'family', 'war', 'comedy', 'romance', 'thriller'].map(
  (name) => additionTheme({ name })
);

/** A film matching two of the library's themes: both show, and nothing is open. */
export const TwoThemes: Story = () => (
  <Frame>
    <AdditionRow addition={addition({ title: 'Found A', year: 2001, themes: TWO_THEMES })} />
  </Frame>
);

/** A film matching seven themes: the first four show, and the rest are asked for. */
export const SevenThemes: Story = () => (
  <Frame>
    <AdditionRow addition={addition({ title: 'Found B', year: 1999, themes: SEVEN_THEMES })} />
  </Frame>
);

/** A film whose first theme is open: its counts and its watched films appear under the row. */
export const EvidenceOpen: Story = () => (
  <Frame>
    <AdditionRow
      addition={addition({ title: 'Found A', year: 2001, themes: TWO_THEMES })}
      defaultOpen="musical"
    />
  </Frame>
);

/** A long title and long theme names, at the narrowest width the page works at (400px). */
export const LongTitleAt400px: Story = () => (
  <div style={{ width: 400 }}>
    <Frame>
      <AdditionRow
        addition={addition({
          title:
            'An Extraordinarily Long Title That Keeps Going Past Any Sensible Width Of A Phone',
          year: 2012,
          themes: [
            additionTheme({ name: 'independent cinema with an unusually long theme name' }),
            additionTheme({ name: 'another long theme name that must wrap rather than scroll' }),
          ],
        })}
      />
    </Frame>
  </div>
);

/** A theme whose evidence failed to load: the failure and a retry show under the row. */
export const EvidenceFailed: Story = () => (
  <Frame>
    <AdditionRow
      addition={addition({ title: 'Found A', year: 2001, themes: TWO_THEMES })}
      defaultOpen="musical"
    />
  </Frame>
);
EvidenceFailed.meta = { mocks: 'additionEvidenceFailed' };
