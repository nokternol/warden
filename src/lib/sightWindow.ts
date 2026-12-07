/** A run of positions in one result, from `first` to `last`, both included. */
export interface PositionRange {
  first: number;
  last: number;
}

/** What a sight window holds. */
export interface SightView {
  /** The positions on screen now, or `null` when none of the list is on screen. */
  onScreen: PositionRange | null;
  /** The positions the owner is about to see: on screen for the whole dwell time. */
  wanted: PositionRange | null;
}

/** How long a position stays on screen before the owner is taken to be about to see it. */
const DWELL_MS = 75;

/** The positions both ranges hold, or `null` when they share none. */
function overlap(a: PositionRange | null, b: PositionRange | null): PositionRange | null {
  if (a === null || b === null) return null;
  const first = Math.max(a.first, b.first);
  const last = Math.min(a.last, b.last);
  return first <= last ? { first, last } : null;
}

function sameRange(a: PositionRange | null, b: PositionRange | null): boolean {
  return a === b || (a !== null && b !== null && a.first === b.first && a.last === b.last);
}

/** One report from the grid, and when it arrived. */
interface Sighting {
  range: PositionRange | null;
  at: number;
}

/**
 * The positions in one result the owner is about to see, and the positions on screen now. Owns that
 * state only: it knows nothing of React, pages, titles or scrolling. The grid reports the rows on
 * screen; time reaches it only as its own timer.
 *
 * A position is wanted once it has been on screen without a break for the dwell time, and stops the
 * moment it leaves. So positions scrolled past faster are never wanted, and slow continuous scrolling
 * wants the positions that stay on screen long enough while it moves.
 */
export class SightWindow {
  private readonly dwellMs: number;
  /** The reports since the newest one at least a dwell time old, oldest first. */
  private sightings: Sighting[] = [];
  private current: SightView = { onScreen: null, wanted: null };
  private dwell: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(options: { dwellMs?: number } = {}) {
    this.dwellMs = options.dwellMs ?? DWELL_MS;
  }

  /** The grid's report of the positions on screen, or `null` when none of the list is. */
  report(range: PositionRange | null): void {
    this.sightings.push({ range, at: Date.now() });
    this.settle();
  }

  /** Stops its timer and forgets every report. It can be told again after. */
  close(): void {
    if (this.dwell !== null) clearTimeout(this.dwell);
    this.dwell = null;
    this.sightings = [];
  }

  /** What it holds now: a new object whenever that changes. */
  readonly view = (): SightView => this.current;

  /** Calls `listener` whenever what it holds changes; answers how to stop. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Works out what is wanted now, and waits for the next moment that can change it. */
  private settle(): void {
    const now = Date.now();
    const dwelt = this.sightings.findLastIndex((s) => now - s.at >= this.dwellMs);
    if (dwelt > 0) this.sightings = this.sightings.slice(dwelt);

    const onScreen = this.sightings.at(-1)?.range ?? null;
    const wanted =
      dwelt === -1
        ? null
        : this.sightings.reduce<PositionRange | null>(
            (held, s) => overlap(held, s.range),
            this.sightings[0].range
          );
    if (!sameRange(onScreen, this.current.onScreen) || !sameRange(wanted, this.current.wanted)) {
      this.current = { onScreen, wanted };
      for (const listener of Array.from(this.listeners)) listener();
    }

    if (this.dwell !== null) clearTimeout(this.dwell);
    this.dwell = null;
    const next = this.sightings[dwelt === -1 ? 0 : 1];
    if (next) this.dwell = setTimeout(() => this.settle(), next.at + this.dwellMs - now);
  }
}
