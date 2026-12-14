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
});
