import type { PositionRange } from './sightWindow';

export interface PageAnswer<Item, About> {
  items: Item[];
  total: number;
  about: About;
  version: number;
}

export interface PageFetcher<Item, About> {
  requestKey: string;
  pageSize: number;
  fetchPage(page: number, signal: AbortSignal): Promise<PageAnswer<Item, About>>;
}

/** Held pages within this many pages of the pages on screen are kept; the rest are let go. */
const KEEP_NEAR_PAGES = 2;

/** What the result follows: the sight window's positions on screen and wanted. */
export interface Sight {
  onScreen: PositionRange | null;
  wanted: PositionRange | null;
}

/** What one position of the result shows. */
export type PositionState<Item> = { item: Item } | { loading: true } | { failed: true };

/** What the result holds, as its readers see it. */
export interface PagedView<Item, About> {
  /** The result's length, or `null` before the first answer. */
  total: number | null;
  at(position: number): PositionState<Item>;
  error: unknown;
  /** What the newest answer says about the data and request it came from. */
  about: About | null;
}

/**
 * One result of known length, held in pages with gaps. Owns its pages and its requests, and knows
 * nothing of media. It follows the sight window: asks, by number, for the pages holding wanted
 * positions, cancels requests the owner moved past, and lets go of pages far from the screen. An
 * answer from a newer version of the data replaces what it holds; one from an older version is
 * ignored.
 */
export class PagedResult<Item, About> {
  private readonly held = new Map<number, Item[]>();
  private readonly asking = new Map<number, AbortController>();
  /** Pages whose request failed: not asked for again until Retry. */
  private readonly failed = new Set<number>();
  /** Pages that answered from an older version since the current one: asked for once more. */
  private readonly outdated = new Set<number>();
  /** Pages that answered from an older version twice: left alone until the version changes. */
  private readonly leftAlone = new Set<number>();
  private lastSight: Sight = { onScreen: null, wanted: null };
  private answered = false;
  private error: unknown = null;
  private total: number | null = null;
  private version = Number.NEGATIVE_INFINITY;
  private about: About | null = null;
  private readonly listeners = new Set<() => void>();
  private current: PagedView<Item, About> = this.snapshot();

  constructor(private readonly fetcher: PageFetcher<Item, About>) {}

  /** Asks for the first page, which is never cancelled before the result has answered once. */
  start(): void {
    this.ask(1);
  }

  /** Cancels every request. The result can be started again after. */
  close(): void {
    for (const request of Array.from(this.asking.values())) request.abort();
    this.asking.clear();
  }

  /** What it holds now: a new object whenever that changes. */
  readonly view = (): PagedView<Item, About> => this.current;

  /** Calls `listener` whenever what it holds changes; answers how to stop. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Takes a new snapshot of what it holds and tells every listener. */
  private changed(): void {
    this.current = this.snapshot();
    for (const listener of Array.from(this.listeners)) listener();
  }

  private snapshot(): PagedView<Item, About> {
    return {
      total: this.total,
      error: this.error,
      about: this.about,
      at: (position) => {
        const page = this.pageOf(position);
        const items = this.held.get(page);
        if (items) return { item: items[position - (page - 1) * this.fetcher.pageSize] };
        return this.failed.has(page) ? { failed: true } : { loading: true };
      },
    };
  }

  /** Clears every failure and asks again for what is needed now. */
  retry(): void {
    this.error = null;
    this.failed.clear();
    if (this.answered) {
      this.follow(this.lastSight);
    } else {
      this.ask(1);
      this.changed();
    }
  }

  /** Takes the sight window's newest positions: cancels, lets go and asks to match them. */
  follow(sight: Sight): void {
    this.lastSight = sight;
    const wanted = this.pagesOf(sight.wanted);
    const onScreen = this.pagesOf(sight.onScreen);
    this.cancelMovedPast(new Set([...wanted, ...onScreen]));
    this.letGoFarFrom(onScreen);
    for (const page of wanted) {
      if (this.mayAsk(page)) this.ask(page);
    }
    this.changed();
  }

  private cancelMovedPast(needed: Set<number>): void {
    for (const [page, request] of Array.from(this.asking)) {
      const firstAnswerDue = page === 1 && !this.answered;
      if (needed.has(page) || firstAnswerDue) continue;
      request.abort();
      this.asking.delete(page);
    }
  }

  private letGoFarFrom(onScreen: number[]): void {
    if (onScreen.length === 0) return;
    const nearFirst = onScreen[0] - KEEP_NEAR_PAGES;
    const nearLast = onScreen[onScreen.length - 1] + KEEP_NEAR_PAGES;
    for (const page of Array.from(this.held.keys())) {
      if (page < nearFirst || page > nearLast) this.held.delete(page);
    }
  }

  private mayAsk(page: number): boolean {
    return ![this.held, this.asking, this.failed, this.leftAlone].some((pages) => pages.has(page));
  }

  private pageOf(position: number): number {
    return Math.floor(position / this.fetcher.pageSize) + 1;
  }

  /** The page numbers holding a range's positions. */
  private pagesOf(range: PositionRange | null): number[] {
    if (range === null) return [];
    const first = this.pageOf(range.first);
    return Array.from({ length: this.pageOf(range.last) - first + 1 }, (_, i) => first + i);
  }

  private ask(page: number): void {
    const request = new AbortController();
    this.asking.set(page, request);
    this.fetcher.fetchPage(page, request.signal).then(
      (answer) => {
        if (request.signal.aborted) return;
        this.asking.delete(page);
        this.receive(page, answer);
        this.follow(this.lastSight);
      },
      (error: unknown) => {
        if (request.signal.aborted) return;
        this.asking.delete(page);
        this.failed.add(page);
        this.error = error;
        this.changed();
      }
    );
  }

  private receive(page: number, answer: PageAnswer<Item, About>): void {
    if (answer.version < this.version) {
      if (this.outdated.has(page)) this.leftAlone.add(page);
      this.outdated.add(page);
      return;
    }
    if (answer.version > this.version) this.moveTo(answer.version);
    this.answered = true;
    this.held.set(page, answer.items);
    this.total = answer.total;
    this.about = answer.about;
  }

  /** A newer version of the data: what is held came from an older one. */
  private moveTo(version: number): void {
    for (const pages of [this.held, this.failed, this.outdated, this.leftAlone]) pages.clear();
    this.error = null;
    this.version = version;
  }
}
