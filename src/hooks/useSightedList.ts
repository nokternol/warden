import { type PageFetcher, PagedResult, type PagedView } from '@app/lib/pagedResult';
import { type PositionRange, SightWindow } from '@app/lib/sightWindow';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

/** One request's sight window and paged result, made and closed together. */
interface Pair<Item, About> {
  requestKey: string;
  sight: SightWindow;
  result: PagedResult<Item, About>;
}

function pairFor<Item, About>(fetcher: PageFetcher<Item, About> | null): Pair<Item, About> | null {
  if (fetcher === null) return null;
  return {
    requestKey: fetcher.requestKey,
    sight: new SightWindow(),
    result: new PagedResult(fetcher),
  };
}

const noChanges = () => () => {};
const nothing = () => null;

/** A results list loaded as the owner is about to see it. */
export interface SightedList<Item, About> {
  /** The request the list answers, as a string compared by value. */
  requestKey: string;
  view: PagedView<Item, About>;
  /** Tells the list the positions on screen, or `null` when none of it is. */
  report(range: PositionRange | null): void;
  retry(): void;
}

/**
 * One results list per request: a sight window and a paged result for the fetcher's request key,
 * made together and closed together. A fresh fetcher with an equal key keeps the list; a new key
 * makes a new one and closes the old. Owns no data, only the pair's lifetime. `null` browses nothing.
 */
export function useSightedList<Item, About>(
  fetcher: PageFetcher<Item, About> | null
): SightedList<Item, About> | null {
  const [pair, setPair] = useState(() => pairFor(fetcher));
  const requestKey = fetcher?.requestKey ?? null;
  if ((pair?.requestKey ?? null) !== requestKey) setPair(pairFor(fetcher));

  const view = useSyncExternalStore(
    pair?.result.subscribe ?? noChanges,
    pair?.result.view ?? nothing,
    pair?.result.view ?? nothing
  );

  useEffect(() => {
    if (pair === null) return;
    const { sight, result } = pair;
    result.start();
    const stopFollowing = sight.subscribe(() => result.follow(sight.view()));
    return () => {
      stopFollowing();
      sight.close();
      result.close();
    };
  }, [pair]);

  // The same functions for the list's whole life, so readers can depend on them.
  const tell = useMemo(
    () =>
      pair && {
        report: (range: PositionRange | null) => pair.sight.report(range),
        retry: () => pair.result.retry(),
      },
    [pair]
  );

  if (pair === null || tell === null || view === null) return null;
  return { requestKey: pair.requestKey, view, ...tell };
}
