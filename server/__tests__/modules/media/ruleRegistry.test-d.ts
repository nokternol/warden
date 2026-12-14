import type { RangeValue, RuleKeys } from '@contract/schemas';
import type { Library, LibraryCopy } from '@server/modules/media/libraryCache';
import type { MediaItem } from '@server/modules/media/mediaItem';
import type { NormalizedMovie } from '@server/modules/media/movie';
import type { RuleEntry, RuleOf, RulesByKey } from '@server/modules/media/ruleRegistry';
import type { NormalizedSeries } from '@server/modules/media/series';
import { describe, expectTypeOf, it } from 'vitest';

// Type tests: Vitest checks these with the compiler (typecheck mode); nothing runs.
type YearKey = typeof RuleKeys.year;
type GenresKey = typeof RuleKeys.genres;

type MovieYear = RuleOf<YearKey, 'movie'>;
type BothYear = RuleOf<YearKey, 'movie' | 'series'>;
type YearValue = Parameters<MovieYear['predicate']>[1];
type YearTest = MovieYear['predicate'];
type MediaRecord = Parameters<YearTest>[0];

type MovieNumberOf = NonNullable<RuleOf<YearKey, 'movie'>['numberOf']>;
type MovieReadOptions = NonNullable<RuleOf<GenresKey, 'movie'>['readOptions']>;

type CopyLists<T extends NormalizedMovie | NormalizedSeries> = readonly (readonly LibraryCopy<
  T extends NormalizedMovie ? 'movie' : 'series'
>[])[];

describe('the rule registry', () => {
  it('a registry missing a rule key is not a registry', () => {
    expectTypeOf<Omit<RulesByKey, typeof RuleKeys.title>>().not.toExtend<RulesByKey>();
  });

  it("a rule's test takes its own data type's value", () => {
    expectTypeOf<(item: MediaRecord, value: RangeValue) => boolean>().toExtend<YearTest>();
  });

  it("a rule's test cannot take another data type's value", () => {
    expectTypeOf<(item: MediaRecord, value: boolean) => boolean>().not.toExtend<YearTest>();
  });

  it("a movie rule's test reads a movie", () => {
    expectTypeOf<(item: NormalizedMovie, value: YearValue) => boolean>().toExtend<
      MovieYear['predicate']
    >();
  });

  it("a movie rule's test cannot read a series", () => {
    expectTypeOf<(item: NormalizedSeries, value: YearValue) => boolean>().not.toExtend<
      MovieYear['predicate']
    >();
  });

  it("a movie rule's number reader reads a movie", () => {
    expectTypeOf<(item: NormalizedMovie) => number | undefined>().toExtend<MovieNumberOf>();
  });

  it("a movie rule's number reader cannot read a series", () => {
    expectTypeOf<(item: NormalizedSeries) => number | undefined>().not.toExtend<MovieNumberOf>();
  });

  it("a movie rule's option reader reads movie copies", () => {
    expectTypeOf<
      (
        copies: CopyLists<NormalizedMovie>,
        library: Library,
        contentTypes: readonly 'movie'[]
      ) => unknown[]
    >().toExtend<MovieReadOptions>();
  });

  it("a movie rule's option reader cannot read series copies", () => {
    expectTypeOf<
      (
        copies: CopyLists<NormalizedSeries>,
        library: Library,
        contentTypes: readonly 'series'[]
      ) => unknown[]
    >().not.toExtend<MovieReadOptions>();
  });

  it('a rule for both content types reads any title', () => {
    expectTypeOf<(item: MediaItem, value: YearValue) => boolean>().toExtend<
      BothYear['predicate']
    >();
  });

  it('a rule for both content types cannot read a movie alone', () => {
    expectTypeOf<(item: NormalizedMovie, value: YearValue) => boolean>().not.toExtend<
      BothYear['predicate']
    >();
  });

  it('an entry with both and a movie case is not a both entry', () => {
    expectTypeOf<{
      both: RuleOf<YearKey, 'movie' | 'series'>;
      movie: RuleOf<YearKey, 'movie'>;
    }>().not.toExtend<Extract<RuleEntry<YearKey>, { both: unknown }>>();
  });

  it('an entry with only both is a both entry', () => {
    expectTypeOf<{ both: RuleOf<YearKey, 'movie' | 'series'> }>().toExtend<
      Extract<RuleEntry<YearKey>, { both: unknown }>
    >();
  });
});
