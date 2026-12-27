import type { PositionState } from '@app/lib/pagedResult';
import type { Story } from '@ladle/react';
import type { ReactNode } from 'react';
import AppLayout from '../AppLayout';
import { MediaCard } from '../MediaCard';
import { VirtualMediaGrid } from './index';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

interface MockItem {
  id: number;
  title: string;
  year: number;
  posterUrl?: string;
}

function makeItems(count: number): MockItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    title: `Movie ${i + 1}`,
    year: 2000 + (i % 25),
    posterUrl: undefined,
  }));
}

function renderItem(item: MockItem) {
  return (
    <MediaCard key={item.id} id={String(item.id)}>
      <MediaCard.Poster alt={item.title} />
      <MediaCard.Content>
        <MediaCard.Title>{item.title}</MediaCard.Title>
        <MediaCard.Year>{item.year}</MediaCard.Year>
      </MediaCard.Content>
    </MediaCard>
  );
}

/** A result of `total` titles whose first `loaded` positions have answered and `failedFrom` on failed. */
function result(loaded: number, failedFrom = Number.POSITIVE_INFINITY) {
  const items = makeItems(loaded);
  return (position: number): PositionState<MockItem> => {
    if (position >= failedFrom) return { failed: true };
    return position < loaded ? { item: items[position] } : { loading: true };
  };
}

/** The grid scrolls inside the page layout, as on the Media page. */
const Page = ({ children }: { children: ReactNode }) => (
  <AppLayout>
    <div className="p-6">{children}</div>
  </AppLayout>
);

const grid = {
  requestKey: 'movie|[]|',
  report: () => {},
  onRetry: () => {},
  renderItem,
  shown: true,
};

// ─── Stories ──────────────────────────────────────────────────────────────────

/** Before the first answer: a flat grid of placeholders. */
export const FirstAnswerLoading: Story = () => (
  <Page>
    <VirtualMediaGrid {...grid} total={null} at={result(0)} />
  </Page>
);

/** A long result with one page loaded: the whole length, placeholders past the first page. */
export const PartlyLoadedLongList: Story = () => (
  <Page>
    <VirtualMediaGrid {...grid} total={2000} at={result(48)} />
  </Page>
);

/** A page that failed: its positions say they could not load. */
export const FailedPage: Story = () => (
  <Page>
    <VirtualMediaGrid {...grid} total={120} at={result(48, 48)} />
  </Page>
);

/** A long one-word title at mini density keeps its column the same width as the rest. */
export const LongOneWordTitle: Story = () => {
  const items = makeItems(24).map((item, i) =>
    i === 0 ? { ...item, title: 'Supercalifragilisticexpialidocious' } : item
  );
  return (
    <Page>
      <VirtualMediaGrid
        {...grid}
        density="mini"
        total={items.length}
        at={(position) => ({ item: items[position] })}
      />
    </Page>
  );
};

/** A hidden list draws nothing. */
export const Hidden: Story = () => (
  <Page>
    <VirtualMediaGrid {...grid} shown={false} total={2000} at={result(48)} />
  </Page>
);
