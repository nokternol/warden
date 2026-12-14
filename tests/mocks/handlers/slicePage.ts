/** The page of `items` a service answers for a start and size; a negative start counts as 0. */
export function slicePage<T>(items: readonly T[], start: number, size: number): T[] {
  const from = Math.max(start, 0);
  return items.slice(from, from + size);
}
