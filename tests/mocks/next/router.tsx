import { useSyncExternalStore } from 'react';

type Query = Record<string, string | string[] | undefined>;
type Url = string | { pathname?: string; query?: Query };
type Address = { pathname: string; query: Query };
type WriteKind = 'push' | 'replace';

/**
 * The router the tests share. It keeps its address and its history: `push` adds an entry,
 * `replace` overwrites the current one, and an address set from outside (a link) adds an entry.
 * `goBack` moves to the previous entry. A page proves a control change by what it reads back.
 * With late writes on, a write lands on a later tick, as a real router's can; held writes land
 * only when the test releases them. Each write answers whether it landed: an address set from
 * outside (a link, Back) while writes are held overtakes them, and they never land.
 */
let history: Address[] = [{ pathname: '/', query: {} }];
let at = 0;
let address: Address = history[at];
let lateWrites = false;
let held: { url: Url; kind: WriteKind; landed: (landed: boolean) => void }[] | null = null;
let listeners: Array<() => void> = [];
type RouterEventHandler = (...args: unknown[]) => void;
const eventHandlers = new Map<string, Set<RouterEventHandler>>();
const events = {
  on: (event: string, handler: RouterEventHandler) => {
    if (!eventHandlers.has(event)) eventHandlers.set(event, new Set());
    eventHandlers.get(event)!.add(handler);
  },
  off: (event: string, handler: RouterEventHandler) => {
    eventHandlers.get(event)?.delete(handler);
  },
  emit: (event: string, ...args: unknown[]) => {
    for (const handler of Array.from(eventHandlers.get(event) ?? [])) handler(...args);
  },
};
const writes: Url[] = [];

function addressOf(url: Url): Address {
  if (typeof url === 'string') {
    const parsed = new URL(url, 'http://localhost');
    return { pathname: parsed.pathname, query: Object.fromEntries(parsed.searchParams) };
  }
  return { pathname: url.pathname ?? address.pathname, query: url.query ?? {} };
}

function show(to: Address) {
  address = to;
  for (const listener of listeners) listener();
}

/** Lands a write: a replace overwrites the current entry, anything else adds one. */
function land(url: Url, kind: WriteKind | 'outside') {
  const to = addressOf(url);
  if (kind === 'replace') {
    history[at] = to;
  } else {
    history = [...history.slice(0, at + 1), to];
    at = history.length - 1;
  }
  show(to);
}

function write(url: Url, kind: WriteKind): Promise<boolean> {
  writes.push(url);
  if (held) {
    const queue = held;
    return new Promise((landed) => queue.push({ url, kind, landed }));
  }
  if (!lateWrites) {
    land(url, kind);
    return Promise.resolve(true);
  }
  return new Promise((resolve) =>
    setTimeout(() => {
      land(url, kind);
      resolve(true);
    }, 0)
  );
}

/** A navigation from outside (a link, Back) overtakes every held write: none of them lands. */
function overtakeHeldWrites() {
  if (!held) return;
  for (const write of held.splice(0)) write.landed(false);
}

/** Puts the address bar at `query` (and `pathname`), as a link would, adding a history entry. */
export function setRouterAddress(query: Query, pathname = address.pathname) {
  overtakeHeldWrites();
  land({ pathname, query }, 'outside');
}

/** Moves to the previous history entry, as Back would. Overtakes held writes, as a link does. */
export function goBack() {
  overtakeHeldWrites();
  if (at === 0) return;
  at -= 1;
  show(history[at]);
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
    for (const { url, kind, landed } of queued) {
      land(url, kind);
      landed(true);
    }
  };
}

/** Starts a navigation to another page, as a link to it would, without landing it. */
export function startLeaving(url: string) {
  events.emit('routeChangeStart', url, { shallow: false });
}

/** Every write asked of the router since the last reset, in order. */
export function routerWrites(): readonly Url[] {
  return writes;
}

/** The address the router shows now: the pathname and query a page reads back. */
export function routerAddress(): Address {
  return address;
}

/** Starts every test afresh: one history entry at `/`, writes landing at once and none recorded. */
export function resetRouter() {
  history = [{ pathname: '/', query: {} }];
  at = 0;
  show(history[at]);
  lateWrites = false;
  held = null;
  writes.length = 0;
  eventHandlers.clear();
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
    push: (url: Url) => write(url, 'push'),
    replace: (url: Url) => write(url, 'replace'),
    reload: () => {},
    back: goBack,
    prefetch: async () => {},
    beforePopState: () => {},
    events,
    isFallback: false,
    isLocaleDomain: false,
    isReady: true,
    isPreview: false,
  };
};
