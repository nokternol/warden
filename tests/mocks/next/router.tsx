import { useSyncExternalStore } from 'react';

type Query = Record<string, string | string[] | undefined>;
type Url = string | { pathname?: string; query?: Query };

/**
 * The router the tests share. It keeps its address: `replace` and `push` change the query and
 * pathname every `useRouter` reader sees, so a page proves a control change by what it reads
 * back. With late writes on, a write lands on a later tick, as a real router's can; held writes
 * land only when the test releases them. Each write answers whether it landed: an address set from
 * outside (a link, Back) while writes are held overtakes them, and they never land.
 */
let address: { pathname: string; query: Query } = { pathname: '/', query: {} };
let lateWrites = false;
let held: { url: Url; landed: (landed: boolean) => void }[] | null = null;
let listeners: Array<() => void> = [];
const writes: Url[] = [];

function land(url: Url) {
  if (typeof url === 'string') {
    const parsed = new URL(url, 'http://localhost');
    address = { pathname: parsed.pathname, query: Object.fromEntries(parsed.searchParams) };
  } else {
    address = { pathname: url.pathname ?? address.pathname, query: url.query ?? {} };
  }
  for (const listener of listeners) listener();
}

function write(url: Url): Promise<boolean> {
  writes.push(url);
  if (held) {
    const queue = held;
    return new Promise((landed) => queue.push({ url, landed }));
  }
  if (!lateWrites) {
    land(url);
    return Promise.resolve(true);
  }
  return new Promise((resolve) =>
    setTimeout(() => {
      land(url);
      resolve(true);
    }, 0)
  );
}

/** Puts the address bar at `query` (and `pathname`), as a link or Back would. */
export function setRouterAddress(query: Query, pathname = address.pathname) {
  if (held) {
    for (const write of held.splice(0)) write.landed(false);
  }
  land({ pathname, query });
}

/** Makes every later write land on a later tick instead of at once. */
export function setLateRouterWrites(late: boolean) {
  lateWrites = late;
}

/** Holds every later write until the returned release lands them, in the order they were asked. */
export function holdRouterWrites(): () => void {
  held = [];
  return () => {
    const queued = held ?? [];
    held = null;
    for (const { url, landed } of queued) {
      land(url);
      landed(true);
    }
  };
}

/** Every write asked of the router since the last reset, in order. */
export function routerWrites(): readonly Url[] {
  return writes;
}

export function resetRouter() {
  address = { pathname: '/', query: {} };
  lateWrites = false;
  held = null;
  writes.length = 0;
}

function subscribe(listener: () => void) {
  listeners = [...listeners, listener];
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

export const useRouter = () => {
  const current = useSyncExternalStore(
    subscribe,
    () => address,
    () => address
  );
  return {
    basePath: '',
    pathname: current.pathname,
    route: current.pathname,
    query: current.query,
    asPath: current.pathname,
    push: write,
    replace: write,
    reload: () => {},
    back: () => {},
    prefetch: async () => {},
    beforePopState: () => {},
    events: {
      on: () => {},
      off: () => {},
      emit: () => {},
    },
    isFallback: false,
    isLocaleDomain: false,
    isReady: true,
    isPreview: false,
  };
};
