import type { PositionState } from '@app/lib/pagedResult';
import type { PositionRange } from '@app/lib/sightWindow';
import { act, render, screen } from '@tests/helpers/component';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AppLayout from '../../AppLayout';
import { MediaCard } from '../../MediaCard';
import { VirtualMediaGrid } from '../index';

/** A result whose first `loaded` positions hold titles named by position; the rest are loading. */
function loadedUpTo(loaded: number) {
  return (position: number): PositionState<string> =>
    position < loaded ? { item: `Title ${position}` } : { loading: true };
}

const renderItem = (title: string) => <div key={title}>{title}</div>;

/**
 * Places an element `offset` px down the scrolled content, which the test DOM cannot lay out: its
 * top on screen moves up as `scroller` scrolls. When the window scrolls, the document's own top
 * moves up with it, as in a browser.
 */
function placeBelowTheTop(
  element: HTMLElement,
  offset: number,
  scroller: HTMLElement = document.documentElement
) {
  const at = (top: number) => () => DOMRect.fromRect({ x: 0, y: top, width: 1200, height: 0 });
  element.getBoundingClientRect = () => at(offset - scroller.scrollTop)();
  if (scroller === document.documentElement) {
    scroller.getBoundingClientRect = () => at(-scroller.scrollTop)();
  }
}

/**
 * Elements measured as 1200x800, as the test setup does, that can be told they changed size: the
 * test DOM never resizes anything on its own.
 */
function resizableElements() {
  const watched: { target: Element; callback: ResizeObserverCallback }[] = [];
  const measure = (target: Element) =>
    [
      {
        target,
        contentRect: { width: 1200, height: 800 },
        borderBoxSize: [{ inlineSize: 1200, blockSize: 800 }],
      },
    ] as unknown as ResizeObserverEntry[];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe(target: Element) {
        watched.push({ target, callback: this.callback });
        this.callback(measure(target), this as unknown as ResizeObserver);
      }
      unobserve() {}
      disconnect() {}
    }
  );
  return {
    resizeAll: () => {
      for (const { target, callback } of watched) {
        callback(measure(target), {} as ResizeObserver);
      }
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.scrollTop = 0;
  Reflect.deleteProperty(document.documentElement, 'getBoundingClientRect');
});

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
        onRetry={() => {}}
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
      onRetry: () => {},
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
        onRetry={() => {}}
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
      onRetry: () => {},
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

  it('with content above the grid, the top row the owner sees counts as on screen', () => {
    const reports: (PositionRange | null)[] = [];
    const { container } = render(
      <VirtualMediaGrid
        total={2000}
        at={loadedUpTo(48)}
        shown
        requestKey="movie|[]|title"
        report={(range) => reports.push(range)}
        onRetry={() => {}}
        renderItem={renderItem}
      />
    );
    const area = document.documentElement;
    placeBelowTheTop(container.firstElementChild as HTMLElement, 1000);

    act(() => {
      area.scrollTop = 3000;
      area.dispatchEvent(new Event('scroll'));
    });

    const firstRow = screen.getAllByTestId('grid-row')[0];
    const columns = firstRow.children.length;
    const topRow = Math.floor(2000 / Number.parseFloat(firstRow.style.height));
    expect(reports.at(-1)?.first).toBe((topRow - 1) * columns);
  });

  it('when content above the grid changes height, the rows on screen are measured again', () => {
    const elements = resizableElements();
    const reports: (PositionRange | null)[] = [];
    const { container } = render(
      <AppLayout>
        <VirtualMediaGrid
          total={2000}
          at={loadedUpTo(48)}
          shown
          requestKey="movie|[]|title"
          report={(range) => reports.push(range)}
          onRetry={() => {}}
          renderItem={renderItem}
        />
      </AppLayout>
    );
    const area = screen.getByRole('main');
    const grid = container.querySelector('[data-testid="grid-length"]')?.parentElement
      ?.parentElement as HTMLElement;
    placeBelowTheTop(grid, 3000, area);
    act(() => {
      area.scrollTop = 3000;
      area.dispatchEvent(new Event('scroll'));
    });
    const firstRow = screen.getAllByTestId('grid-row')[0];
    const columns = firstRow.children.length;
    const rowHeight = Number.parseFloat(firstRow.style.height);

    placeBelowTheTop(grid, 1000, area);
    act(() => elements.resizeAll());

    const topRow = Math.floor(2000 / rowHeight);
    expect(reports.at(-1)?.first).toBe((topRow - 1) * columns);
  });

  it('a new request opens at the page top when the first row is under the pinned top bar', () => {
    const props = {
      total: 2000,
      at: loadedUpTo(48),
      shown: true,
      report: () => {},
      onRetry: () => {},
      renderItem,
    };
    const layout = (requestKey: string) => (
      <AppLayout topBar={<div data-testid="top-bar" />}>
        <VirtualMediaGrid {...props} requestKey={requestKey} />
      </AppLayout>
    );
    const { container, rerender } = render(layout('movie|[]|title'));
    const area = screen.getByRole('main');
    const grid = container.querySelector('[data-testid="grid-length"]')?.parentElement
      ?.parentElement as HTMLElement;
    screen.getByTestId('top-bar').getBoundingClientRect = () =>
      DOMRect.fromRect({ x: 0, y: 0, width: 1200, height: 56 });
    placeBelowTheTop(grid, 530, area);
    area.scrollTop = 500;

    rerender(layout('movie|[]|year'));

    expect(area.scrollTop).toBe(0);
  });

  it('switching to a tab opens it at the page top', () => {
    const props = {
      total: 2000,
      at: loadedUpTo(48),
      requestKey: 'series|[]|title',
      report: () => {},
      onRetry: () => {},
      renderItem,
    };
    const { rerender } = render(<VirtualMediaGrid {...props} shown={false} />);
    document.documentElement.scrollTop = 500;

    rerender(<VirtualMediaGrid {...props} shown />);

    expect(document.documentElement.scrollTop).toBe(0);
  });
});
