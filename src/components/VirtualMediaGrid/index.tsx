import type { CardDensity } from '@app/hooks/useCardDensity';
import type { PositionState } from '@app/lib/pagedResult';
import type { PositionRange } from '@app/lib/sightWindow';
import { useVirtualizer } from '@tanstack/react-virtual';
import type React from 'react';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ScrollAreaContext } from '../AppLayout';
import { MediaCard } from '../MediaCard';
import { CARD_ROW, columnGapRem, rowHeightPx } from '../MediaCard/cardRow';

/** The positions the grid holds placeholders for before a result has answered and its length is known. */
const FIRST_PAGE_POSITIONS = Array.from({ length: 48 }, (_, position) => position);

// ─── Column breakpoints ────────────────────────────────────────────────────────
// Uses container width (not viewport) so sidebar-narrowed areas get correct cols.
// The 480px threshold gives a tablet 3 columns at normal density: the ~220px sidebar
// narrows a 768px viewport to ~548px, which would otherwise show 2 oversized columns.

function getColumnCount(width: number, density: CardDensity = 'normal'): number {
  if (density === 'large') {
    if (width >= 1536) return 5;
    if (width >= 1280) return 4;
    if (width >= 1024) return 3;
    if (width >= 768) return 3;
    if (width >= 480) return 2;
    return 2;
  }
  if (density === 'compact') {
    if (width >= 1536) return 9;
    if (width >= 1280) return 7;
    if (width >= 1024) return 6;
    if (width >= 768) return 5;
    if (width >= 480) return 3;
    return 2;
  }
  if (density === 'mini') {
    if (width >= 1536) return 10;
    if (width >= 1280) return 8;
    if (width >= 1024) return 7;
    if (width >= 768) return 6;
    if (width >= 480) return 3;
    return 2;
  }
  // normal
  if (width >= 1536) return 8;
  if (width >= 1280) return 6;
  if (width >= 1024) return 5;
  if (width >= 768) return 4;
  if (width >= 480) return 3;
  return 2;
}

/** The root font size in px, which the card sizes in rem follow. */
function remPx(): number {
  if (typeof document === 'undefined') return 16;
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface VirtualMediaGridProps<T> {
  /** The result's length, or `null` before it has answered. */
  total: number | null;
  /** What each position shows: its title, a loading placeholder, or a could-not-load one. */
  at: (position: number) => PositionState<T>;
  /** Whether the list is on screen. A hidden list draws nothing and reports nothing. */
  shown: boolean;
  /** The request the result answers; a change opens the list at the page top. */
  requestKey: string;
  /** Tells the list's sight window the positions on screen, or `null` when none are. */
  report: (range: PositionRange | null) => void;
  renderItem: (item: T) => React.ReactNode;
  /** Asks again for the positions that could not load, from any of them. */
  onRetry: () => void;
  className?: string;
  density?: CardDensity;
  /** The height of a card's text under its poster, in rem, when it says more than title and year. */
  contentBlockRem?: number;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * The results grid: the whole result's length from its first answer, every row at one fixed
 * height, with a placeholder for each position not yet loaded. Holds no loading state: it reads
 * each position from the result, and reports the rows on screen to the list's sight window.
 */
export function VirtualMediaGrid<T>({
  total,
  at,
  shown,
  requestKey,
  report,
  renderItem,
  onRetry,
  className,
  density = 'normal',
  contentBlockRem = CARD_ROW.contentBlockRem,
}: VirtualMediaGridProps<T>) {
  // measureRef stays mounted across loading transitions, so the column count never resets.
  const measureRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const columnCount = getColumnCount(containerWidth, density);
  const rem = remPx();
  const gapPx = columnGapRem(columnCount) * rem;

  useEffect(() => {
    if (!measureRef.current) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0].contentRect.width;
      // A hidden panel measures 0 wide; keep the last real width.
      if (width > 0) setContainerWidth(width);
    });
    observer.observe(measureRef.current);
    return () => observer.disconnect();
  }, []);

  const gridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
    gap: `${columnGapRem(columnCount)}rem`,
    width: '100%',
    ['--card-content-block' as string]: `${contentBlockRem}rem`,
  };

  useEffect(() => {
    if (!shown) report(null);
  }, [shown, report]);

  // The grid alone decides where the shared scroll area stands. When the list is shown, or its
  // request changes while its first row is above the owner's view (under a pinned top bar), it opens
  // at the page top: filters and toolbar in view. Its rows mount only after that, so they never report a range from before.
  const scrollArea = useContext(ScrollAreaContext);
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const opened = shown && openedFor === requestKey;
  useLayoutEffect(() => {
    if (!shown) {
      setOpenedFor(null);
      return;
    }
    if (openedFor === requestKey) return;
    // Mounting with the page, the area is not attached yet, and a new area starts at the top.
    const area = scrollArea.element();
    const grid = measureRef.current;
    const firstRowAbove =
      grid !== null && grid.getBoundingClientRect().top < scrollArea.visibleTop();
    if (area && (openedFor === null ? area.scrollTop !== 0 : firstRowAbove)) area.scrollTop = 0;
    setOpenedFor(requestKey);
  }, [shown, requestKey, openedFor, scrollArea]);

  if (!shown) return <div ref={measureRef} className={className} />;

  if (total === null) {
    return (
      <div ref={measureRef} className={className}>
        {/* Unseen until the width is known, so the placeholders never show in the wrong columns. */}
        <div
          style={{ ...gridStyle, rowGap: `${CARD_ROW.rowGapRem}rem` }}
          className={containerWidth === 0 ? 'invisible' : undefined}
        >
          {FIRST_PAGE_POSITIONS.map((position) => (
            <MediaCard.Skeleton key={position} />
          ))}
        </div>
      </div>
    );
  }

  const columnWidth =
    containerWidth > 0 ? (containerWidth - gapPx * (columnCount - 1)) / columnCount : 0;
  return (
    <div ref={measureRef} className={className}>
      {containerWidth > 0 && opened && (
        <VirtualRows
          total={total}
          at={at}
          renderItem={renderItem}
          onRetry={onRetry}
          columnCount={columnCount}
          rowHeight={rowHeightPx(columnWidth, rem, contentBlockRem)}
          gridStyle={gridStyle}
          report={report}
          gridRef={measureRef}
        />
      )}
    </div>
  );
}

// ─── Inner component — separates hooks from conditional logic ─────────────────

interface VirtualRowsProps<T> {
  total: number;
  at: (position: number) => PositionState<T>;
  renderItem: (item: T) => React.ReactNode;
  onRetry: () => void;
  columnCount: number;
  rowHeight: number;
  gridStyle: React.CSSProperties;
  report: (range: PositionRange | null) => void;
  gridRef: React.RefObject<HTMLDivElement | null>;
}

function VirtualRows<T>({
  total,
  at,
  renderItem,
  onRetry,
  columnCount,
  rowHeight,
  gridStyle,
  report,
  gridRef,
}: VirtualRowsProps<T>) {
  const scrollArea = useContext(ScrollAreaContext);
  const rowCount = Math.ceil(total / columnCount);
  // How far down the scrolled content the grid starts, below the top bar, filters and toolbar.
  // Rows are placed by the virtualizer from the content's top, and drawn from the grid's.
  const [scrollMargin, setScrollMargin] = useState(0);

  // Content above the grid changing height (filters, notices) moves the grid: placed again at once.
  useEffect(() => {
    const content = scrollArea.content();
    if (!content) return;
    const observer = new ResizeObserver(() => {
      if (gridRef.current) setScrollMargin(scrollArea.offsetOf(gridRef.current));
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [scrollArea, gridRef]);

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    estimateSize: () => rowHeight,
    overscan: 2,
    scrollMargin,
    getScrollElement: scrollArea.element,
    // Attaching never scrolls: the grid alone decides where the shared scroll area stands.
    initialOffset: () => scrollArea.element()?.scrollTop ?? 0,
  });

  // Fixed rows: a new height (width, density, font size) is told to the virtualizer at once, since
  // it keeps the sizes it has worked out until told to measure again.
  const measuredHeight = useRef(rowHeight);
  useLayoutEffect(() => {
    if (measuredHeight.current === rowHeight) return;
    measuredHeight.current = rowHeight;
    rowVirtualizer.measure();
  }, [rowVirtualizer, rowHeight]);

  // The rows on screen, plus one either side, as positions in the result: reported after every
  // render that changes them, since the virtualizer does not notify when only the columns change.
  // The rows are worked out first: the virtualizer updates its range only while doing so.
  const rows = rowVirtualizer.getVirtualItems();
  const visible = rowVirtualizer.range;
  const firstRow = visible ? Math.max(0, visible.startIndex - 1) : null;
  const lastRow = visible ? Math.min(rowCount - 1, visible.endIndex + 1) : null;
  useEffect(() => {
    if (firstRow === null || lastRow === null || total === 0) return;
    // A grid that has moved down the content is placed again first; its rows are reported after.
    const margin = gridRef.current ? scrollArea.offsetOf(gridRef.current) : 0;
    if (margin !== scrollMargin) {
      setScrollMargin(margin);
      return;
    }
    report({
      first: firstRow * columnCount,
      last: Math.min(total - 1, (lastRow + 1) * columnCount - 1),
    });
  }, [report, firstRow, lastRow, columnCount, total, gridRef, scrollArea, scrollMargin]);

  return (
    <div className="relative">
      <div
        data-testid="grid-length"
        style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }}
      >
        {rows.map((virtualRow) => {
          const first = virtualRow.index * columnCount;
          const positions = Array.from({ length: columnCount }, (_, i) => first + i).filter(
            (position) => position < total
          );
          return (
            <div
              key={virtualRow.key}
              data-testid="grid-row"
              data-index={virtualRow.index}
              style={{
                ...gridStyle,
                position: 'absolute',
                top: 0,
                height: `${rowHeight}px`,
                transform: `translateY(${virtualRow.start - scrollMargin}px)`,
                paddingBottom: `${CARD_ROW.rowGapRem}rem`,
              }}
            >
              {positions.map((position) => {
                const state = at(position);
                if ('item' in state) return renderItem(state.item);
                if ('failed' in state)
                  return <MediaCard.Unloaded key={position} onRetry={onRetry} />;
                return <MediaCard.Skeleton key={position} />;
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default VirtualMediaGrid;
