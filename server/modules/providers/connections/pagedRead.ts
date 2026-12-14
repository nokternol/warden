/**
 * One page of a service's list, as the service answered it.
 */
export interface ServicePage<T> {
  items: T[];
  total: number;
}

/**
 * Reads every item of one service list, page by page, until it holds the list's total.
 *
 * @param pageSize - How many items to request per page
 * @param fetchServicePage - Function that fetches one page given start and size
 * @param keyOf - Function that extracts the item's key for detecting list shifts
 * @returns All items in the order the pages gave them
 */
export async function readPaged<T>(
  pageSize: number,
  fetchServicePage: (start: number, size: number) => Promise<ServicePage<T>>,
  keyOf: (item: T) => string | number
): Promise<T[]> {
  const all: T[] = [];
  let start = 0;

  while (true) {
    const page = await fetchServicePage(start, pageSize);
    for (const item of page.items) {
      const key = keyOf(item);
      if (key === undefined || key === null || key === '') {
        throw new Error('Page has an item with a missing or empty key');
      }
      all.push(item);
    }

    if (all.length >= page.total) {
      break;
    }

    start += pageSize;
  }

  return all;
}
