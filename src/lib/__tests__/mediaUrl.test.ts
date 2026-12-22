import { canOpenInMedia, mediaUrlFor, readMediaUrl, withFilterParams } from '@app/lib/mediaUrl';
import type { MediaRuleDescriptor } from '@contract/media';
import { DataTypes, type Filter, RuleKeys } from '@contract/schemas';
import { describe, expect, it } from 'vitest';

const RULES: MediaRuleDescriptor[] = [
  {
    key: 'title',
    label: 'Title',
    dataType: 'string',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
  },
  {
    key: 'year',
    label: 'Year',
    dataType: 'range',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
  },
  {
    key: 'watched',
    label: 'W',
    dataType: 'boolean',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
  },
  {
    key: 'tagIds',
    label: 'Tags',
    dataType: 'instance-ids',
    options: [],
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
  },
  {
    key: 'tagIds',
    label: 'Tags',
    dataType: 'instance-ids',
    options: [],
    contentTypes: ['series'],
    suppliedFor: ['series'],
  },
];

const MORE_RULES: MediaRuleDescriptor[] = [
  ...RULES,
  {
    key: 'requestStatus',
    label: 'Request status',
    dataType: 'string',
    options: [],
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
  },
  {
    key: 'genres',
    label: 'Genres',
    dataType: 'string-list',
    options: [],
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
  },
];

describe('chosen names in the Media URL', () => {
  const genresRule = MORE_RULES.find((r) => r.key === 'genres')!;

  it('writes several chosen names as one parameter each, and reads them back', () => {
    const movie: Filter[] = [
      {
        ruleKey: RuleKeys.genres,
        dataType: DataTypes['string-list'],
        value: ['Smith, Jones', 'Drama'],
      },
    ];
    const { query } = mediaUrlFor({ tab: 'movie', filters: { movie } }, MORE_RULES);
    expect(query).toEqual({ genres: ['Smith, Jones', 'Drama'] });
    expect(readMediaUrl(query, MORE_RULES).filters.movie).toEqual(movie);
  });

  it('writes one chosen name as plain text, as the router reports it, and reads it back', () => {
    const movie: Filter[] = [
      { ruleKey: RuleKeys.genres, dataType: DataTypes['string-list'], value: ['Smith, Jones'] },
    ];
    const { query } = mediaUrlFor({ tab: 'movie', filters: { movie } }, MORE_RULES);
    expect(query).toEqual({ genres: 'Smith, Jones' });
    expect(readMediaUrl(query, MORE_RULES).filters.movie).toEqual(movie);
  });

  it('reads an address in the old joined form as one name, never as several', () => {
    const { filters } = readMediaUrl({ genres: 'Drama,Horror' }, MORE_RULES);
    expect(filters.movie).toEqual([
      { ruleKey: RuleKeys.genres, dataType: DataTypes['string-list'], value: ['Drama,Horror'] },
    ]);
  });

  it.each([
    ['empty text', ''],
    ['no names', []],
    ['an empty name', ['Drama', '']],
    ['one name twice', ['Drama', 'Drama']],
  ])('ignores chosen names the contract refuses: %s', (_label, value) => {
    const { filters } = readMediaUrl({ genres: value }, MORE_RULES);
    expect(filters.movie).toEqual([]);
  });

  it('ignores a repeated parameter that holds one value', () => {
    const { filters, sort } = readMediaUrl(
      { watched: ['true', 'false'], title: ['a', 'b'], movieSort: ['year_desc', 'title_asc'] },
      MORE_RULES
    );
    expect(filters.movie).toEqual([]);
    expect(sort.movie).toBe('title_asc');
  });

  it('clearing chosen names removes every one from the address', () => {
    const params = withFilterParams(
      { genres: ['A', 'B'], title: 'x' },
      genresRule,
      undefined,
      MORE_RULES
    );
    expect(params).toEqual({ title: 'x' });
  });

  it('reads the well-formed ids of a tags parameter and drops the rest', () => {
    const { filters } = readMediaUrl(
      { movieTagIds: '1:2, x ,3,0:1,1:0,2:2.5,1:2:3,-1:4, 4:7 ' },
      MORE_RULES
    );
    expect(filters.movie).toEqual([
      {
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [
          { providerId: 1, id: 2 },
          { providerId: 4, id: 7 },
        ],
      },
    ]);
  });
});

describe('readMediaUrl', () => {
  it('puts the qualifying instance inside an instance-scoped value', () => {
    const { filters } = readMediaUrl({ movieTagIds: '3:1,3:2' }, RULES);
    expect(filters.movie).toEqual([
      {
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [
          { providerId: 3, id: 1 },
          { providerId: 3, id: 2 },
        ],
      },
    ]);
  });

  it('a yes/no filter in the Media URL reads as true or false', () => {
    const { filters } = readMediaUrl({ watched: 'true' }, RULES);
    expect(filters.movie).toMatchObject([{ ruleKey: RuleKeys.watched, value: true }]);
  });

  it('keeps the two content types of a key both rules use apart', () => {
    const { filters } = readMediaUrl(
      {
        movieTagIds: '1:1,1:2',
        seriesTagIds: '1:3,1:4',
      },
      RULES
    );
    expect(filters.movie).toEqual([
      {
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [
          { providerId: 1, id: 1 },
          { providerId: 1, id: 2 },
        ],
      },
    ]);
    expect(filters.series).toEqual([
      {
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [
          { providerId: 1, id: 3 },
          { providerId: 1, id: 4 },
        ],
      },
    ]);
  });

  it('gives a filter covering both content types to both', () => {
    const { filters } = readMediaUrl({ yearMin: '2000', yearMax: '2020' }, RULES);
    expect(filters.movie).toEqual([
      { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 2000, max: 2020 } },
    ]);
    expect(filters.series).toEqual(filters.movie);
  });

  it('leaves out an empty title search, so a saved query does not carry it', () => {
    const { filters } = readMediaUrl({ title: '', watched: 'true' }, RULES);
    expect(filters.movie).toEqual([
      { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true },
    ]);
  });

  it('drops a parameter naming no offered rule', () => {
    const { filters } = readMediaUrl({ seriesWatched: 'true', imdbRating: '7' }, RULES);
    expect(filters).toEqual({ movie: [], series: [] });
  });

  it.each([
    ['ids that are not numbers', { movieTagIds: 'abc' }, []],
    [
      'an empty year bound',
      { yearMin: '', yearMax: '2020' },
      [{ ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { max: 2020 } }],
    ],
    ['a year bound that is not a number', { yearMin: 'abc' }, []],
    ['a yes/no value that is neither', { watched: 'maybe' }, []],
  ])('ignores %s, a value its rule cannot take', (_, query, movieFilters) => {
    expect(readMediaUrl(query, RULES).filters.movie).toEqual(movieFilters);
  });

  it('reads each content type’s sort and the tab', () => {
    const choice = readMediaUrl({ seriesSort: 'year_desc', tab: 'series' }, RULES);
    expect(choice.sort).toEqual({ movie: 'title_asc', series: 'year_desc' });
    expect(choice.tab).toBe('series');
  });
});

describe('mediaUrlFor', () => {
  it('writes a tags choice spanning two instances as one parameter of instance and id pairs, and reads it back', () => {
    const filter: Filter = {
      ruleKey: RuleKeys.tagIds,
      dataType: DataTypes['instance-ids'],
      value: [
        { providerId: 2, id: 5 },
        { providerId: 1, id: 3 },
      ],
    };
    const { query } = mediaUrlFor({ tab: 'movie', filters: { movie: [filter] } }, RULES);
    expect(query).toEqual({ movieTagIds: '2:5,1:3' });
    expect(readMediaUrl(query, RULES).filters.movie).toEqual([filter]);
  });

  it('turns a query into the URL Media reads its filters from', () => {
    const url = mediaUrlFor(
      {
        tab: 'movie',
        filters: {
          movie: [
            { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 1990 } },
            { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false },
            {
              ruleKey: RuleKeys.tagIds,
              dataType: DataTypes['instance-ids'],
              value: [
                { providerId: 3, id: 1 },
                { providerId: 3, id: 2 },
              ],
            },
          ],
        },
      },
      RULES
    );
    expect(url).toEqual({
      pathname: '/media',
      query: { yearMin: '1990', watched: 'false', movieTagIds: '3:1,3:2' },
    });
  });

  it('opens the series tab for a series query', () => {
    expect(mediaUrlFor({ tab: 'series', filters: {} }, RULES).query).toEqual({ tab: 'series' });
  });

  it('names a sort only when it is not the default', () => {
    const url = mediaUrlFor(
      { tab: 'movie', filters: {}, sort: { movie: 'title_asc', series: 'year_desc' } },
      RULES
    );
    expect(url.query).toEqual({ seriesSort: 'year_desc' });
  });

  it('reads back as the choice it was written from', () => {
    const choice = readMediaUrl(
      {
        title: 'Heat',
        movieTagIds: '2:1',
        seriesTagIds: '2:4',
      },
      RULES
    );
    expect(readMediaUrl(mediaUrlFor(choice, RULES).query, RULES)).toEqual(choice);
  });
});

describe('canOpenInMedia', () => {
  it('is true when every filter has an offered rule for the content type', () => {
    expect(
      canOpenInMedia(
        {
          contentType: 'movie',
          filters: [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false }],
        },
        RULES
      )
    ).toBe(true);
  });

  it('is false when a filter would be lost, since Media would show a wider set', () => {
    expect(
      canOpenInMedia(
        {
          contentType: 'series',
          filters: [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false }],
        },
        RULES
      )
    ).toBe(false);
  });
});

describe('every data type in the Media URL', () => {
  it('a filter of each data type, written to the Media URL and read back, is the same filter', () => {
    const movie: Filter[] = [
      { ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'alien' },
      { ruleKey: RuleKeys.requestStatus, dataType: DataTypes.string, value: 'declined' },
      { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true },
      { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 1990, max: 2000 } },
      {
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [
          { providerId: 4, id: 1 },
          { providerId: 4, id: 2 },
        ],
      },
      { ruleKey: RuleKeys.genres, dataType: DataTypes['string-list'], value: ['Drama', 'Horror'] },
    ];
    const { query } = mediaUrlFor({ tab: 'movie', filters: { movie } }, MORE_RULES);
    const read = readMediaUrl(query, MORE_RULES);
    expect(read.filters.movie).toHaveLength(movie.length);
    expect(read.filters.movie).toEqual(expect.arrayContaining(movie));
  });

  it('an address holding a request status number is dropped', () => {
    const { filters } = readMediaUrl({ requestStatus: '4' }, MORE_RULES);
    expect(filters.movie).toEqual([]);
  });

  it('an id past the safe integer range is dropped', () => {
    const { filters } = readMediaUrl({ movieTagIds: '9007199254740993' }, MORE_RULES);
    expect(filters.movie).toEqual([]);
  });
});

describe('withFilterParams and the Media URL round trip', () => {
  const yearRule = RULES[1];
  const titleRule = RULES[0];

  it('changing a range filter removes a bound it no longer sets', () => {
    const written = withFilterParams(
      { yearMin: '2000', yearMax: '2010' },
      yearRule,
      { min: 2005 },
      RULES
    );
    expect(written.yearMin).toBe('2005');
    expect('yearMax' in written).toBe(false);
  });

  it("drops a range's old lower bound when the filter is replaced by one with only an upper bound", () => {
    const written = withFilterParams(
      { yearMin: '1990', yearMax: '2000' },
      yearRule,
      { max: 2010 },
      RULES
    );
    expect('yearMin' in written).toBe(false);
    expect(written.yearMax).toBe('2010');
  });

  it('clearing a text filter to empty text leaves no parameter', () => {
    const written = withFilterParams({ title: 'abc' }, titleRule, '', RULES);
    expect('title' in written).toBe(false);
  });

  it('a range with one bound and a provider id above 9 round-trip through the Media URL', () => {
    const movie: Filter[] = [
      { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { max: 2000 } },
      {
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [{ providerId: 12, id: 1 }],
      },
    ];
    const { query } = mediaUrlFor({ tab: 'movie', filters: { movie } }, RULES);
    expect(readMediaUrl(query, RULES).filters.movie).toEqual(movie);
  });

  it('a parameter whose value the contract refuses for its rule is dropped', () => {
    const served: MediaRuleDescriptor[] = [
      {
        key: RuleKeys.requestStatus,
        label: 'Request status',
        dataType: 'string',
        contentTypes: ['movie'],
        suppliedFor: ['movie'],
      },
    ];
    expect(readMediaUrl({ requestStatus: 'abc' }, served).filters.movie).toEqual([]);
  });
});
