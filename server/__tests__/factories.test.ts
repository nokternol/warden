import { describe, expect, it } from 'vitest';
/**
 * Factory helpers — radarrMovie and sonarrSeries.
 * Verifies factories return valid typed objects and accept partial overrides.
 */
import { radarrMovie, sonarrSeries } from '../../tests/factories/anyProgram';

describe('radarrMovie', () => {
  it('returns a RadarrMovie with sensible defaults', () => {
    const movie = radarrMovie();
    expect(movie.id).toBeTypeOf('number');
    expect(movie.title).toBeTypeOf('string');
    expect(movie.hasFile).toBeTypeOf('boolean');
    expect(movie.monitored).toBeTypeOf('boolean');
    expect(Array.isArray(movie.tags)).toBe(true);
  });

  it('merges overrides into the default', () => {
    const movie = radarrMovie({ id: 99, title: 'Blade Runner', year: 1982, hasFile: false });
    expect(movie.id).toBe(99);
    expect(movie.title).toBe('Blade Runner');
    expect(movie.year).toBe(1982);
    expect(movie.hasFile).toBe(false);
  });
});

describe('sonarrSeries', () => {
  it('returns a SonarrSeries with sensible defaults', () => {
    const series = sonarrSeries();
    expect(series.id).toBeTypeOf('number');
    expect(series.title).toBeTypeOf('string');
    expect(series.status).toBeTypeOf('string');
    expect(series.monitored).toBeTypeOf('boolean');
    expect(Array.isArray(series.seasons)).toBe(true);
  });

  it('merges overrides into the default', () => {
    const series = sonarrSeries({ id: 77, title: 'The Wire', year: 2002, status: 'ended' });
    expect(series.id).toBe(77);
    expect(series.title).toBe('The Wire');
    expect(series.year).toBe(2002);
    expect(series.status).toBe('ended');
  });
});
