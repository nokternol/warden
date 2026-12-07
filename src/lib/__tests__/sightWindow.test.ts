import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SightWindow } from '../sightWindow';

const DWELL = 100;

describe('SightWindow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('a position on screen for the dwell time becomes wanted', () => {
    const sight = new SightWindow({ dwellMs: DWELL });

    sight.report({ first: 0, last: 11 });
    vi.advanceTimersByTime(DWELL);

    expect(sight.view().wanted).toEqual({ first: 0, last: 11 });
  });

  it('a position scrolled past faster than the dwell time is never wanted', () => {
    const sight = new SightWindow({ dwellMs: DWELL });

    sight.report({ first: 0, last: 11 });
    vi.advanceTimersByTime(DWELL / 2);
    sight.report({ first: 48, last: 59 });
    vi.advanceTimersByTime(DWELL / 2);

    expect(sight.view().wanted).toBeNull();
  });

  it('a position stops being wanted the moment it leaves the screen', () => {
    const sight = new SightWindow({ dwellMs: DWELL });
    sight.report({ first: 0, last: 11 });
    vi.advanceTimersByTime(DWELL);

    sight.report({ first: 6, last: 17 });

    expect(sight.view().wanted).toEqual({ first: 6, last: 11 });
  });

  it('slow continuous scrolling wants positions while moving', () => {
    const sight = new SightWindow({ dwellMs: DWELL });

    sight.report({ first: 0, last: 11 });
    vi.advanceTimersByTime(DWELL / 2);
    sight.report({ first: 3, last: 14 });
    vi.advanceTimersByTime(DWELL / 2);
    sight.report({ first: 6, last: 17 });
    vi.advanceTimersByTime(DWELL / 2);
    sight.report({ first: 9, last: 20 });

    expect(sight.view().wanted).toEqual({ first: 9, last: 14 });
  });

  it('with no list on screen nothing is wanted', () => {
    const sight = new SightWindow({ dwellMs: DWELL });
    sight.report({ first: 0, last: 11 });
    vi.advanceTimersByTime(DWELL);

    sight.report(null);

    expect(sight.view()).toEqual({ onScreen: null, wanted: null });
  });
});
