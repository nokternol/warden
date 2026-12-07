import type { PositionState } from '@app/lib/pagedResult';
import type { PositionRange } from '@app/lib/sightWindow';
import { render, screen } from '@tests/helpers/component';
import { describe, expect, it } from 'vitest';
import { MediaCard } from '../../MediaCard';
import { VirtualMediaGrid } from '../index';

/** A result whose first `loaded` positions hold titles named by position; the rest are loading. */
function loadedUpTo(loaded: number) {
  return (position: number): PositionState<string> =>
    position < loaded ? { item: `Title ${position}` } : { loading: true };
}

const renderItem = (title: string) => <div key={title}>{title}</div>;

describe('MediaCard.Skeleton', () => {
  it('renders without props', () => {
    render(<MediaCard.Skeleton />);
    expect(screen.getByTestId('media-card-skeleton')).toBeInTheDocument();
  });
});

describe('VirtualMediaGrid', () => {
  it('a result that has answered once is its whole height, with one page loaded', () => {
    render(
      <VirtualMediaGrid
        total={2000}
        at={loadedUpTo(48)}
        shown
        requestKey="movie|[]|title"
        report={() => {}}
        renderItem={renderItem}
      />
    );

    const firstRow = screen.getAllByTestId('grid-row')[0];
    const columns = firstRow.children.length;
    const rowHeight = Number.parseFloat(firstRow.style.height);
    const height = Number.parseFloat(screen.getByTestId('grid-length').style.height);
    expect(height).toBeCloseTo(Math.ceil(2000 / columns) * rowHeight);
  });

  it('a title not yet loaded shows a placeholder marked as loading, then the title when its page answers', () => {
    const props = {
      total: 2000,
      shown: true,
      requestKey: 'movie|[]|title',
      report: () => {},
      renderItem,
    };
    const { rerender } = render(<VirtualMediaGrid {...props} at={loadedUpTo(0)} />);
    const loading = screen.getAllByTestId('media-card-skeleton')[0].getAttribute('aria-busy');

    rerender(<VirtualMediaGrid {...props} at={loadedUpTo(48)} />);

    expect([loading, screen.getByText('Title 0')]).toEqual(['true', expect.anything()]);
  });

  it('the last row on screen reports only positions that exist', () => {
    const reports: (PositionRange | null)[] = [];
    render(
      <VirtualMediaGrid
        total={7}
        at={loadedUpTo(7)}
        shown
        requestKey="movie|[]|title"
        report={(range) => reports.push(range)}
        renderItem={renderItem}
      />
    );

    expect(reports.at(-1)).toEqual({ first: 0, last: 6 });
  });

  it('a hidden tab draws nothing, reports nothing on screen, and its first answer does not move the page', () => {
    const reports: (PositionRange | null)[] = [];
    const props = {
      at: loadedUpTo(48),
      shown: false,
      requestKey: 'series|[]|title',
      report: (range: PositionRange | null) => reports.push(range),
      renderItem,
    };
    document.documentElement.scrollTop = 500;
    const { rerender } = render(<VirtualMediaGrid {...props} total={null} />);

    rerender(<VirtualMediaGrid {...props} total={2000} />);

    expect([
      screen.queryAllByTestId('media-card-skeleton').length,
      screen.queryAllByTestId('grid-row').length,
      reports.at(-1),
      document.documentElement.scrollTop,
    ]).toEqual([0, 0, null, 500]);
  });

  it('switching to a tab opens it at the page top', () => {
    const props = {
      total: 2000,
      at: loadedUpTo(48),
      requestKey: 'series|[]|title',
      report: () => {},
      renderItem,
    };
    const { rerender } = render(<VirtualMediaGrid {...props} shown={false} />);
    document.documentElement.scrollTop = 500;

    rerender(<VirtualMediaGrid {...props} shown />);

    expect(document.documentElement.scrollTop).toBe(0);
  });
});
