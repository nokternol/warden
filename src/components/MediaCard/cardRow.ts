/**
 * The sizes of one row of media cards, in rem, the same at every density. The results grid lays out
 * every row at the height they give, so a card and its placeholder fill exactly this much: the
 * poster (2:3 of the column width), the gap under it, a content block holding two title lines and
 * the year, and the space under the row.
 */
export const CARD_ROW = {
  /** The gap between the poster and the content block. */
  posterGapRem: 0.5,
  /** Two lines of `text-sm` title (1.25rem each) and the `text-xs` year (1rem) with its 0.125rem margin. */
  contentBlockRem: 3.625,
  /** The space under each row. */
  rowGapRem: 1,
} as const;

/** The gap between columns, which narrows at two columns or fewer. */
export function columnGapRem(columns: number): number {
  return columns <= 2 ? 0.75 : 1;
}

/**
 * One row's height in px, for columns of `columnWidth` px at a root font size of `remPx`. Cards that
 * say more than a title and year give the height of their own content block.
 */
export function rowHeightPx(
  columnWidth: number,
  remPx: number,
  contentBlockRem: number = CARD_ROW.contentBlockRem
): number {
  const { posterGapRem, rowGapRem } = CARD_ROW;
  return columnWidth * 1.5 + (posterGapRem + contentBlockRem + rowGapRem) * remPx;
}
