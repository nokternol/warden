import { summarizeFilters } from '@app/lib/utils/filterSummary';
import type { MediaRuleDescriptor } from '@contract/media';
import { DataTypes, type Filter, RuleKeys } from '@contract/schemas';
import { describe, expect, it } from 'vitest';

const base = { contentTypes: ['movie'] as const, suppliedFor: ['movie'] as const };
const RULES: MediaRuleDescriptor[] = [
  { ...base, key: 'year', label: 'Year', dataType: 'range' },
  { ...base, key: 'addedDaysAgo', label: 'Added (days ago)', dataType: 'range' },
  { ...base, key: 'watched', label: 'Watched', dataType: 'boolean' },
  {
    ...base,
    key: 'monitored',
    label: 'Monitored',
    dataType: 'boolean',
    valueLabels: { true: 'Monitored', false: 'Unmonitored' },
  },
  {
    ...base,
    key: RuleKeys.seriesStatus,
    label: 'Status',
    dataType: 'string',
    options: [{ value: 'ended', label: 'Ended' }],
  },
  {
    ...base,
    key: 'tagIds',
    label: 'Tags',
    dataType: 'instance-ids',
    options: [
      { value: 1, label: 'list-import', providerId: 3, providerName: 'Radarr' },
      { value: 1, label: 'other-instance', providerId: 4, providerName: 'Radarr 2' },
    ],
  },
  {
    ...base,
    key: 'genres',
    label: 'Genres',
    dataType: 'string-list',
    options: [
      { value: 'Drama', label: 'Drama' },
      { value: 'Comedy', label: 'Comedy' },
    ],
  },
];

const one = (filter: Filter) => summarizeFilters([filter], RULES, 'movie')[0];

describe('summarizeFilters', () => {
  it("names a saved series query's tags from the series instance, even when a movie tag has the same id", () => {
    const tagRules: MediaRuleDescriptor[] = [
      {
        ...base,
        key: 'tagIds',
        label: 'Tags',
        dataType: 'instance-ids',
        options: [{ value: 1, label: 'list-import', providerId: 3, providerName: 'Radarr' }],
      },
      {
        key: 'tagIds',
        label: 'Tags',
        contentTypes: ['series'],
        suppliedFor: ['series'],
        dataType: 'instance-ids',
        options: [{ value: 1, label: 'anime', providerId: 5, providerName: 'Sonarr' }],
      },
    ];
    expect(
      summarizeFilters(
        [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [{ providerId: 5, id: 1 }],
          },
        ],
        tagRules,
        'series'
      )
    ).toEqual(['Tags: anime']);
  });

  it('formats a range instead of [object Object]', () => {
    expect(
      one({ ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 1990, max: 2000 } })
    ).toBe('Year: 1990–2000');
    expect(
      one({ ruleKey: RuleKeys.addedDaysAgo, dataType: DataTypes.range, value: { min: 90 } })
    ).toBe('Added (days ago): 90 or more');
    expect(one({ ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { max: 2000 } })).toBe(
      'Year: up to 2000'
    );
  });

  it('names instance ids from their options, for the right instance', () => {
    expect(
      one({
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [{ providerId: 3, id: 1 }],
      })
    ).toBe('Tags: list-import (Radarr)');
  });

  it('names every chosen tag, marking one its rule no longer lists', () => {
    const rules: MediaRuleDescriptor[] = [
      {
        ...base,
        key: 'tagIds',
        label: 'Tags',
        dataType: 'instance-ids',
        options: [{ value: 10, label: 'Kids', providerId: 3, providerName: 'Radarr' }],
      },
    ];
    const [summary] = summarizeFilters(
      [
        {
          ruleKey: RuleKeys.tagIds,
          dataType: DataTypes['instance-ids'],
          value: [
            { providerId: 3, id: 10 },
            { providerId: 3, id: 99 },
          ],
        },
      ],
      rules,
      'movie'
    );
    expect(summary).toBe('Tags: Kids; 99 (unlisted)');
    expect(summary).toContain('Kids');
    expect(summary).toMatch(/99\s*\(unlisted\)/i);
    expect(summary).not.toContain('selected');
  });

  it('names a chosen tag by its id, unmarked, while its rule is not known', () => {
    const [summary] = summarizeFilters(
      [
        {
          ruleKey: RuleKeys.tagIds,
          dataType: DataTypes['instance-ids'],
          value: [{ providerId: 3, id: 5 }],
        },
      ],
      [],
      'movie'
    );
    expect(summary.endsWith(': 5')).toBe(true);
    expect(summary).not.toMatch(/unlisted/i);
  });

  it('marks a chosen genre its rule no longer lists', () => {
    const rules: MediaRuleDescriptor[] = [
      {
        ...base,
        key: 'genres',
        label: 'Genres',
        dataType: 'string-list',
        options: [{ value: 'Horror', label: 'Horror' }],
      },
    ];
    const [summary] = summarizeFilters(
      [
        {
          ruleKey: RuleKeys.genres,
          dataType: DataTypes['string-list'],
          value: ['Horror', 'Noir'],
        },
      ],
      rules,
      'movie'
    );
    expect(summary).toBe('Genres: Horror; Noir (unlisted)');
  });

  it('marks a chosen option its rule no longer lists', () => {
    expect(
      one({ ruleKey: RuleKeys.seriesStatus, dataType: DataTypes.string, value: 'continuing' })
    ).toBe('Status: continuing (unlisted)');
  });

  it('names the instance of a chosen tag its instance no longer lists', () => {
    const rules: MediaRuleDescriptor[] = [
      {
        ...base,
        key: 'tagIds',
        label: 'Tags',
        dataType: 'instance-ids',
        options: [
          { value: 3, label: 'Kids', providerId: 1, providerName: 'Radarr A' },
          { value: 4, label: 'Keep', providerId: 2, providerName: 'Radarr B' },
        ],
      },
    ];
    const [summary] = summarizeFilters(
      [
        {
          ruleKey: RuleKeys.tagIds,
          dataType: DataTypes['instance-ids'],
          value: [
            { providerId: 1, id: 5 },
            { providerId: 2, id: 5 },
          ],
        },
      ],
      rules,
      'movie'
    );
    expect(summary).toBe('Tags: 5 (unlisted, Radarr A); 5 (unlisted, Radarr B)');
  });

  it('tells apart same-named profiles of two instances', () => {
    const rules: MediaRuleDescriptor[] = [
      {
        ...base,
        key: 'qualityProfileIds',
        label: 'Quality profile',
        dataType: 'instance-ids',
        options: [
          { value: 4, label: '4K', providerId: 1, providerName: 'Radarr A' },
          { value: 4, label: '4K', providerId: 2, providerName: 'Radarr B' },
        ],
      },
    ];
    const [summary] = summarizeFilters(
      [
        {
          ruleKey: RuleKeys.qualityProfileIds,
          dataType: DataTypes['instance-ids'],
          value: [{ providerId: 1, id: 4 }],
        },
      ],
      rules,
      'movie'
    );
    expect(summary).toContain('4K');
    expect(summary).toContain('Radarr A');
    expect(summary).not.toContain('Radarr B');
  });

  it('uses value labels and option labels', () => {
    expect(one({ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false })).toBe(
      'Watched: No'
    );
    expect(one({ ruleKey: RuleKeys.monitored, dataType: DataTypes.boolean, value: true })).toBe(
      'Monitored: Monitored'
    );
    expect(
      one({ ruleKey: RuleKeys.seriesStatus, dataType: DataTypes.string, value: 'ended' })
    ).toBe('Status: Ended');
  });

  it('names a request status from its options', () => {
    const requestStatus: MediaRuleDescriptor = {
      ...base,
      key: 'requestStatus',
      label: 'Request status',
      dataType: 'string',
      options: [
        { value: 'pending', label: 'Pending' },
        { value: 'approved', label: 'Approved' },
      ],
    };
    expect(
      summarizeFilters(
        [{ ruleKey: RuleKeys.requestStatus, dataType: DataTypes.string, value: 'approved' }],
        [requestStatus],
        'movie'
      )
    ).toEqual(['Request status: Approved']);
  });

  it('separates a multi-value list with semicolons', () => {
    expect(
      one({
        ruleKey: RuleKeys.genres,
        dataType: DataTypes['string-list'],
        value: ['Drama', 'Comedy'],
      })
    ).toBe('Genres: Drama; Comedy');
  });

  it('separates chosen names so that a comma inside one is not read as the end of it', () => {
    const crouching = 'Crouching Tiger, Hidden Dragon Collection';
    const collectionRule: MediaRuleDescriptor = {
      ...base,
      key: 'collectionName',
      label: 'Collection',
      dataType: 'string-list',
      options: [
        { value: crouching, label: crouching },
        { value: 'Star Wars Collection', label: 'Star Wars Collection' },
      ],
    };
    const collection = (value: string[]): Filter => ({
      ruleKey: RuleKeys.collectionName,
      dataType: DataTypes['string-list'],
      value,
    });

    expect(
      summarizeFilters(
        [collection([crouching, 'Star Wars Collection'])],
        [collectionRule],
        'movie'
      )[0]
    ).toBe(`Collection: ${crouching}; Star Wars Collection`);
    expect(summarizeFilters([collection([crouching, 'Noir'])], [collectionRule], 'movie')[0]).toBe(
      `Collection: ${crouching}; Noir (unlisted)`
    );
    expect(
      summarizeFilters([collection([crouching, 'Star Wars Collection'])], [], 'movie')[0]
    ).toBe(`Collection name: ${crouching}; Star Wars Collection`);
  });

  it('shows no chip for a filter saved with an empty text value', () => {
    expect(
      summarizeFilters(
        [{ ruleKey: RuleKeys.title, dataType: DataTypes.string, value: '' }],
        RULES,
        'movie'
      )
    ).toEqual([]);
  });

  it('words a rule no longer described, rather than showing its key', () => {
    expect(
      one({ ruleKey: RuleKeys.radarrStatus, dataType: DataTypes.string, value: 'released' })
    ).toBe('Radarr status: released');
  });
});
