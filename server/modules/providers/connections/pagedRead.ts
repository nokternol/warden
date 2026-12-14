/**
 * One page of a service's list, as the service answered it: the items it sent and the
 * total it reports for the whole list.
 */
export interface ServicePage<T> {
  items: T[];
  total: number;
}

/** How many times a read starts again when the list shifts under it, before it fails. */
const READ_ATTEMPTS = 3;

/** The list changed while it was read, so the pages held do not form one list. */
const LIST_SHIFTED = Symbol('list shifted');

/**
 * Reads every item of one service list, page by page, until it holds the total the service
 * reports. After the first page each request starts one item early, so the first item it
 * answers must be the last item already held: a different one means the list shifted, and
 * the read starts again. So does a read that holds one key twice, because a sort key that
 * ties can order the tied items differently for another offset. A list that keeps shifting,
 * or a page that breaks its contract, fails the read with no partial list.
 */
export async function readPaged<T>(
  pageSize: number,
  fetchServicePage: (start: number, size: number) => Promise<ServicePage<T>>,
  keyOf: (item: T) => string | number | null | undefined
): Promise<T[]> {
  const checkedPage = async (start: number, size: number) => {
    const page = await fetchServicePage(start, size);
    if (!Number.isInteger(page.total) || page.total < 0) {
      throw new Error('A service page holds no valid total');
    }
    for (const item of page.items) {
      const key = keyOf(item);
      if (key === undefined || key === null || key === '')
        throw new Error('A service page holds an item with no key');
    }
    return page;
  };

  const readOnce = async (): Promise<T[] | typeof LIST_SHIFTED> => {
    const first = await checkedPage(0, pageSize);
    const held = [...first.items];
    if (held.length >= first.total) return held;
    if (held.length === 0) return LIST_SHIFTED;

    while (true) {
      const last = held[held.length - 1];
      const page = await checkedPage(held.length - 1, pageSize + 1);
      const [overlap, ...fresh] = page.items;
      if (overlap === undefined || keyOf(overlap) !== keyOf(last)) return LIST_SHIFTED;
      if (fresh.length === 0) return LIST_SHIFTED;
      held.push(...fresh);
      if (new Set(held.map(keyOf)).size < held.length) return LIST_SHIFTED;
      if (held.length >= page.total) return held;
    }
  };

  for (let attempt = 1; attempt <= READ_ATTEMPTS; attempt++) {
    const read = await readOnce();
    if (read !== LIST_SHIFTED) return read;
  }
  throw new Error('The service list kept changing while it was read');
}
