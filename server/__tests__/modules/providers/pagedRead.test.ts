/**
 * Reading a service's whole list one page at a time.
 *
 * Run: vitest run --project server
 */
import { readPaged, type ServicePage } from '@server/modules/providers/connections/pagedRead';
import { describe, expect, it } from 'vitest';

interface PageRequest {
  start: number;
  size: number;
}

/** A working stand-in for a service's list: answers a page of `items` and records each request. */
function serviceList<T>(items: T[]) {
  const requests: PageRequest[] = [];
  const fetchServicePage = async (start: number, size: number): Promise<ServicePage<T>> => {
    requests.push({ start, size });
    return { items: items.slice(start, start + size), total: items.length };
  };
  return { fetchServicePage, requests };
}

/**
 * Like `serviceList`, but the list can change between requests: `onRequest` is called with the
 * request's number (the first request is 1) and the live `items`, before the request is answered,
 * and may change `items` in place.
 */
function changingServiceList<T>(
  items: T[],
  onRequest: (requestNumber: number, items: T[]) => void
) {
  const requests: PageRequest[] = [];
  const fetchServicePage = async (start: number, size: number): Promise<ServicePage<T>> => {
    requests.push({ start, size });
    onRequest(requests.length, items);
    return { items: items.slice(start, start + size), total: items.length };
  };
  return { fetchServicePage, requests };
}

interface Item {
  id: number;
}

const keyOfItem = (item: Item) => item.id;

describe('Paged read', () => {
  it('reads every item of a list longer than one page, in order, each once', async () => {
    const items: Item[] = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }];
    const { fetchServicePage } = serviceList(items);

    const result = await readPaged(2, fetchServicePage, keyOfItem);

    expect(result).toEqual(items);
  });

  it('fails when an item has no key', async () => {
    const items = [{ id: 'a' }, { id: '' }, { id: 'c' }];
    const { fetchServicePage } = serviceList(items);

    await expect(readPaged(10, fetchServicePage, (item) => item.id)).rejects.toThrow();
  });

  it('reads the list again when an item before its position is removed mid-read', async () => {
    const items: Item[] = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }, { id: 6 }];
    const { fetchServicePage } = changingServiceList(items, (requestNumber, live) => {
      if (requestNumber === 2) live.splice(0, 1);
    });

    const result = await readPaged(2, fetchServicePage, keyOfItem);

    expect(result).toEqual([{ id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }, { id: 6 }]);
  });

  it('fails when a page has no valid total', async () => {
    const items: Item[] = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const fetchServicePage = async (start: number, size: number): Promise<ServicePage<Item>> => ({
      items: items.slice(start, start + size),
      total: -1,
    });

    await expect(readPaged(10, fetchServicePage, keyOfItem)).rejects.toThrow();
  });

  it('fails when a page total is not a whole number', async () => {
    const items: Item[] = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const fetchServicePage = async (start: number, size: number): Promise<ServicePage<Item>> => ({
      items: items.slice(start, start + size),
      total: 2.5,
    });

    await expect(readPaged(1, fetchServicePage, keyOfItem)).rejects.toThrow();
  });
});
