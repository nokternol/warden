import { useRouter } from 'next/router';
import { useEffect, useLayoutEffect, useReducer, useRef } from 'react';

export type AddressParams = Record<string, string | string[] | undefined>;

/** A change to the address bar: the parameters it should hold, given the newest ones asked for. */
export type Rewrite = (params: AddressParams) => AddressParams;

const TYPING_PAUSE_MS = 300;

interface Waiting {
  key: string;
  /** Tells this wait's pause apart from an earlier one under the same key. */
  id: number;
  rewrite: Rewrite;
}

/** What the address bar holds: the address shown, and only what it asked for and has not yet seen. */
interface AddressBarState {
  shown: AddressParams;
  onTheirWay: AddressParams[];
  waiting: Waiting[];
  nextId: number;
}

/** Everything that can happen to the address bar, from the page, the router or the clock. */
type AddressBarEvent =
  | { type: 'change'; rewrite: Rewrite; touched: readonly string[] }
  | { type: 'type'; key: string; rewrite: Rewrite }
  | { type: 'pauseEnded'; id: number }
  | { type: 'shown'; params: AddressParams }
  | { type: 'dropped'; params: AddressParams };

/** What the address bar asks of the world: a write to the router, or a pause started or cancelled. */
type AddressBarEffect =
  | { type: 'write'; params: AddressParams }
  | { type: 'startPause'; id: number }
  | { type: 'cancelPause'; id: number };

type Next = { state: AddressBarState; effects: AddressBarEffect[] };

/** Whether two sets of parameters name the same parameters and values. */
function sameParams(a: AddressParams, b: AddressParams): boolean {
  const entries = (q: AddressParams) =>
    JSON.stringify(Object.entries(q).sort(([x], [y]) => (x < y ? -1 : 1)));
  return entries(a) === entries(b);
}

/** The newest address written: the last write on its way, or the address shown. */
function written(state: AddressBarState): AddressParams {
  return state.onTheirWay.at(-1) ?? state.shown;
}

/** The newest address asked for: the newest written, then each waiting change. */
function askedOf(state: AddressBarState): AddressParams {
  return state.waiting.reduce((params, { rewrite }) => rewrite(params), written(state));
}

/** Applies `rewrite` to the newest address written and writes it, keeping `waiting`. */
function writing(state: AddressBarState, rewrite: Rewrite, waiting: Waiting[]): Next {
  const params = rewrite(written(state));
  return {
    state: { ...state, onTheirWay: [...state.onTheirWay, params], waiting },
    effects: [{ type: 'write', params }],
  };
}

function cancelling(waits: Waiting[]): AddressBarEffect[] {
  return waits.map(({ id }) => ({ type: 'cancelPause', id }));
}

/**
 * The one place every event is ordered and decides what the address bar holds next. A pause ending
 * is an event like any other: a wait a later change replaced or cancelled is no longer held, so its
 * pause ending changes nothing.
 */
function nextAddressBar(state: AddressBarState, event: AddressBarEvent): Next {
  switch (event.type) {
    case 'change': {
      const touched = state.waiting.filter((w) => event.touched.includes(w.key));
      const kept = state.waiting.filter((w) => !event.touched.includes(w.key));
      const next = writing(state, event.rewrite, kept);
      return { state: next.state, effects: [...cancelling(touched), ...next.effects] };
    }
    case 'type': {
      const id = state.nextId;
      const replaced = state.waiting.filter((w) => w.key === event.key);
      const kept = state.waiting.filter((w) => w.key !== event.key);
      return {
        state: {
          ...state,
          nextId: id + 1,
          waiting: [...kept, { key: event.key, id, rewrite: event.rewrite }],
        },
        effects: [...cancelling(replaced), { type: 'startPause', id }],
      };
    }
    case 'pauseEnded': {
      const ended = state.waiting.find((w) => w.id === event.id);
      if (!ended) return { state, effects: [] };
      return writing(
        state,
        ended.rewrite,
        state.waiting.filter((w) => w !== ended)
      );
    }
    case 'shown': {
      if (sameParams(event.params, state.shown)) return { state, effects: [] };
      const landed = state.onTheirWay.findIndex((params) => sameParams(params, event.params));
      if (landed >= 0) {
        const onTheirWay = state.onTheirWay.slice(landed + 1);
        return { state: { ...state, shown: event.params, onTheirWay }, effects: [] };
      }
      // An address the address bar did not write came from outside (Back, a link): it replaces
      // everything held.
      return {
        state: { ...state, shown: event.params, onTheirWay: [], waiting: [] },
        effects: cancelling(state.waiting),
      };
    }
    case 'dropped': {
      // A write the router dropped, overtaken by a later navigation, will never be shown.
      const onTheirWay = state.onTheirWay.filter((params) => params !== event.params);
      return { state: { ...state, onTheirWay }, effects: [] };
    }
  }
}

/**
 * The page's address bar as the page talks to it. The router's address is the only truth; this
 * holds only what the page has asked of it and not yet seen: its writes on their way, and the
 * changes waiting for a typing pause, one per key. The page, the router and the clock all reach it
 * as events, which `nextAddressBar` orders in one place; this hook only carries out the writes and
 * pauses it returns.
 */
export function useAddressBar() {
  const router = useRouter();
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const latest = useRef(router);
  latest.current = router;
  const state = useRef<AddressBarState>({
    shown: router.query,
    onTheirWay: [],
    waiting: [],
    nextId: 0,
  });
  const pauses = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const carryOut = (effect: AddressBarEffect) => {
    switch (effect.type) {
      case 'write': {
        const { pathname } = latest.current;
        void latest.current
          .replace({ pathname, query: effect.params }, undefined, { shallow: true })
          .then((landed) => {
            if (!landed) dispatch({ type: 'dropped', params: effect.params });
          });
        return;
      }
      case 'startPause': {
        const timer = setTimeout(() => {
          pauses.current.delete(effect.id);
          dispatch({ type: 'pauseEnded', id: effect.id });
        }, TYPING_PAUSE_MS);
        pauses.current.set(effect.id, timer);
        return;
      }
      case 'cancelPause':
        clearTimeout(pauses.current.get(effect.id));
        pauses.current.delete(effect.id);
        return;
    }
  };

  /** Decides `event` against the address the router shows now, and carries out what follows. */
  const dispatch = (event: AddressBarEvent) => {
    const events: AddressBarEvent[] = [{ type: 'shown', params: latest.current.query }, event];
    for (const happened of events) {
      const next = nextAddressBar(state.current, happened);
      state.current = next.state;
      for (const effect of next.effects) carryOut(effect);
    }
    rerender();
  };

  // The router showing a new address is an event too, taken in before the page paints it.
  useLayoutEffect(() => {
    if (!sameParams(router.query, state.current.shown)) {
      dispatch({ type: 'shown', params: router.query });
    }
  });

  useEffect(() => {
    const held = pauses.current;
    return () => {
      for (const timer of Array.from(held.values())) clearTimeout(timer);
    };
  }, []);

  return {
    /** The address as the router shows it. */
    shown: router.query as AddressParams,
    /** The newest address asked for: the newest written, then each waiting change. */
    asked: askedOf(state.current),
    /** Writes `rewrite` now, cancelling every waiting change under `touched`. */
    change: (rewrite: Rewrite, touched: readonly string[] = []) =>
      dispatch({ type: 'change', rewrite, touched }),
    /** Holds `rewrite` under `key`, replacing any change held there; writes it once typing pauses. */
    changeAfterPause: (key: string, rewrite: Rewrite) => dispatch({ type: 'type', key, rewrite }),
  };
}
