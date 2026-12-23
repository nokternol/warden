import { DataTypes, type Filter, RequestStatuses, RuleKeys } from '@contract/schemas';
import { MetadataProviderType } from '@server/database/schema';
import type { LibraryCopy } from '@server/modules/media/libraryCache';
import { MediaQueryEngine } from '@server/modules/media/mediaQueryEngine';
import { normalizeRadarrMovie } from '@server/modules/media/normalizeMedia';
import type { RadarrMovie, ReportedFacts } from '@server/modules/providers';
import { describe, expect, it } from 'vitest';
import { radarrMovie } from '../../../../tests/factories/anyProgram';

let nextCopyId = 1;

/** What answered about a title, as the library cache loads it: who answered, and the facts. */
interface Answers {
  answeredBy?: MetadataProviderType[];
  facts?: Partial<ReportedFacts>;
}

/**
 * One copy of title `title` held by Radarr instance `providerId`, as the library cache loads it.
 * Its facts are the ones the given answers hold.
 */
function copyOf(
  title: number,
  providerId: number,
  movie: Partial<RadarrMovie> = {},
  answers: Answers = {}
): LibraryCopy {
  const record = radarrMovie({ id: nextCopyId, title: `Title ${title}`, ...movie });
  const item = normalizeRadarrMovie(record, providerId);
  item._sourceIds.identity = title;
  Object.assign(item, answers.facts);
  return {
    mediaItemId: nextCopyId++,
    mediaIdentityId: title,
    providerId,
    record,
    links: { plexRatingKey: null, jellyfinItemId: null },
    answeredBy: new Set(answers.answeredBy),
    item,
    identity: { title: record.title, year: record.year ?? null },
  };
}

const HAS_FILE: Filter = { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true };
const WATCHED: Filter = { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true };
const UNWATCHED: Filter = { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false };
const MONITORED: Filter = { ruleKey: RuleKeys.monitored, dataType: DataTypes.boolean, value: true };
const UNMONITORED: Filter = {
  ruleKey: RuleKeys.monitored,
  dataType: DataTypes.boolean,
  value: false,
};
const HAS_ISSUE: Filter = { ruleKey: RuleKeys.hasIssue, dataType: DataTypes.boolean, value: true };
const NO_ISSUE: Filter = { ruleKey: RuleKeys.hasIssue, dataType: DataTypes.boolean, value: false };
const NO_FILE: Filter = { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: false };
const APPROVED: Filter = {
  ruleKey: RuleKeys.requestStatus,
  dataType: DataTypes.string,
  value: RequestStatuses.approved,
};
const KEEP_LABEL: Filter = {
  ruleKey: RuleKeys.labels,
  dataType: DataTypes['string-list'],
  value: ['keep'],
};

/** One monitored film with a file, held by Radarr instance 1, with what answered about it. */
function film(answers: Answers = {}): LibraryCopy {
  return copyOf(1, 1, { monitored: true, hasFile: true }, answers);
}

describe('MediaQueryEngine.select — which titles conditions select', () => {
  const engine = new MediaQueryEngine();

  it('answers a title selected through one copy once, with all its copies and the copy that met', () => {
    const missingOnA = copyOf(1, 1, { hasFile: false });
    const otherTitle = copyOf(2, 1, { hasFile: false });
    const downloadedOnB = copyOf(1, 2, { hasFile: true });

    const selected = engine.select([missingOnA, otherTitle, downloadedOnB], {
      contentType: 'movie',
      include: [[HAS_FILE]],
      exclude: [],
    });

    expect(selected).toEqual([
      { mediaIdentityId: 1, copies: [missingOnA, downloadedOnB], met: [downloadedOnB] },
    ]);
  });

  it("meets an instance-scoped value only through that instance's copy", () => {
    const taggedOnA = copyOf(1, 1, { tags: [7] });
    const untaggedOnB = copyOf(2, 2, { tags: [] });
    const taggedOnB = copyOf(2, 2, { tags: [7] });

    const selected = engine.select([taggedOnA, untaggedOnB, taggedOnB], {
      contentType: 'movie',
      include: [
        [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [{ providerId: 2, id: 7 }],
          },
        ],
      ],
      exclude: [],
    });

    expect(selected.map((t) => t.mediaIdentityId)).toEqual([2]);
    expect(selected[0].met).toEqual([taggedOnB]);
  });

  it('selects a title whose copies meet different filters of one query', () => {
    const missingOnA = copyOf(1, 1, { hasFile: false, tags: [] });
    const taggedOnB = copyOf(1, 2, { hasFile: true, tags: [7] });

    const selected = engine.select([missingOnA, taggedOnB], {
      contentType: 'movie',
      include: [
        [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [{ providerId: 2, id: 7 }],
          },
          { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: false },
        ],
      ],
      exclude: [],
    });

    expect(selected).toEqual([{ mediaIdentityId: 1, copies: [missingOnA, taggedOnB], met: [] }]);
  });

  it('selects nothing with no included query, and every title with an included query of no filters', () => {
    const copies = [copyOf(1, 1), copyOf(2, 1), copyOf(1, 2)];

    const none = engine.select(copies, { contentType: 'movie', include: [], exclude: [] });
    const every = engine.select(copies, { contentType: 'movie', include: [[]], exclude: [] });

    expect(none).toEqual([]);
    expect(every.map((t) => [t.mediaIdentityId, t.copies.length])).toEqual([
      [1, 2],
      [2, 1],
    ]);
  });

  it('does not select a title one copy of which meets an included query and another an excluded one', () => {
    const downloadedOnA = copyOf(1, 1, { hasFile: true, tags: [] });
    const keptOnB = copyOf(1, 2, { hasFile: false, tags: [7] });
    const plain = copyOf(2, 1, { hasFile: true, tags: [] });

    const selected = engine.select([downloadedOnA, keptOnB, plain], {
      contentType: 'movie',
      include: [[HAS_FILE]],
      exclude: [
        [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [{ providerId: 2, id: 7 }],
          },
        ],
      ],
    });

    expect(selected.map((t) => t.mediaIdentityId)).toEqual([2]);
  });

  it('meets a chosen tag only through the instance that minted it, when two instances mint the same number', () => {
    const tag3OnOne = copyOf(1, 1, { tags: [3] });
    const tag3OnTwo = copyOf(2, 2, { tags: [3] });
    const tag5OnTwo = copyOf(3, 2, { tags: [5] });

    const selected = engine.select([tag3OnOne, tag3OnTwo, tag5OnTwo], {
      contentType: 'movie',
      include: [
        [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [
              { providerId: 1, id: 3 },
              { providerId: 2, id: 5 },
            ],
          },
        ],
      ],
      exclude: [],
    });

    expect(selected.map((t) => t.mediaIdentityId)).toEqual([1, 3]);
  });

  it('protects a title whose copies meet different filters of an excluded query', () => {
    const missingOnA = copyOf(1, 1, { hasFile: false, tags: [] });
    const taggedOnB = copyOf(1, 2, { hasFile: true, tags: [7] });

    const selected = engine.select([missingOnA, taggedOnB], {
      contentType: 'movie',
      include: [[]],
      exclude: [
        [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [{ providerId: 2, id: 7 }],
          },
          { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: false },
        ],
      ],
    });

    expect(selected).toEqual([]);
  });
});

describe('MediaQueryEngine.select — a fact nobody has answered about', () => {
  const engine = new MediaQueryEngine();

  const selectedIds = (copies: LibraryCopy[], include: Filter[][], exclude: Filter[][]) =>
    engine.select(copies, { contentType: 'movie', include, exclude }).map((s) => s.mediaIdentityId);

  it.each([
    { case: 'nobody answered', answers: {}, selected: false },
    {
      case: 'Plex says never watched',
      answers: { answeredBy: [MetadataProviderType.PLEX], facts: { playCount: 0 } },
      selected: true,
    },
    {
      case: 'Plex says watched',
      answers: { answeredBy: [MetadataProviderType.PLEX], facts: { playCount: 5 } },
      selected: false,
    },
    {
      case: 'only Jellyfin answered',
      answers: { answeredBy: [MetadataProviderType.JELLYFIN], facts: { playCount: 0 } },
      selected: true,
    },
    {
      case: 'only Tautulli answered',
      answers: { answeredBy: [MetadataProviderType.TAUTULLI], facts: { playCount: 2 } },
      selected: false,
    },
    {
      case: 'only Seerr answered',
      answers: { answeredBy: [MetadataProviderType.SEERR], facts: { hasIssue: false } },
      selected: false,
    },
  ])('watched films excluded, $case', ({ answers, selected }) => {
    expect(selectedIds([film(answers)], [[]], [[WATCHED]])).toEqual(selected ? [1] : []);
  });

  it.each([
    { case: 'nobody answered', answers: {}, selected: false },
    {
      case: 'only Plex answered',
      answers: { answeredBy: [MetadataProviderType.PLEX], facts: { playCount: 0 } },
      selected: false,
    },
    {
      case: 'Seerr says no issue',
      answers: { answeredBy: [MetadataProviderType.SEERR], facts: { hasIssue: false } },
      selected: true,
    },
    {
      case: 'Seerr says an issue',
      answers: { answeredBy: [MetadataProviderType.SEERR], facts: { hasIssue: true } },
      selected: false,
    },
  ])('films with no issue included, $case', ({ answers, selected }) => {
    expect(selectedIds([film(answers)], [[NO_ISSUE]], [])).toEqual(selected ? [1] : []);
  });

  it('takes an empty answer as known', () => {
    const seerrNoRequest = film({
      answeredBy: [MetadataProviderType.SEERR],
      facts: { hasIssue: false },
    });
    const plexNoLabels = film({
      answeredBy: [MetadataProviderType.PLEX],
      facts: { playCount: 0 },
    });

    expect(selectedIds([seerrNoRequest], [[]], [[APPROVED]])).toEqual([1]);
    expect(selectedIds([plexNoLabels], [[]], [[KEEP_LABEL]])).toEqual([1]);
  });

  it('needs every fact the conditions use, even in a query that could not change the result', () => {
    expect(selectedIds([film()], [[MONITORED], [UNWATCHED]], [])).toEqual([]);
    expect(selectedIds([film()], [[]], [[WATCHED, UNMONITORED]])).toEqual([]);
  });

  it("needs no service's answer for conditions on the library's own facts", () => {
    expect(selectedIds([film()], [[MONITORED]], [[NO_FILE]])).toEqual([1]);
  });

  it('judges each title on its own answers', () => {
    const answered = film({ answeredBy: [MetadataProviderType.PLEX], facts: { playCount: 0 } });
    const unanswered = copyOf(2, 1, { monitored: true, hasFile: true });

    expect(selectedIds([answered, unanswered], [[]], [[WATCHED]])).toEqual([1]);
  });
});

describe('MediaQueryEngine.leftOut — which titles conditions leave out for an unknown fact', () => {
  const engine = new MediaQueryEngine();
  const PLEX_NEVER_WATCHED = { answeredBy: [MetadataProviderType.PLEX], facts: { playCount: 0 } };
  const SEERR_NO_ISSUE = { answeredBy: [MetadataProviderType.SEERR], facts: { hasIssue: false } };
  const SEERR_ISSUE = { answeredBy: [MetadataProviderType.SEERR], facts: { hasIssue: true } };

  const LEFT_OUT_CASES = [
    {
      name: 'would be deleted if unwatched',
      copy: film(),
      include: [[MONITORED]],
      exclude: [[WATCHED]],
      unknown: ['watched'],
    },
    {
      name: 'would be chosen if unwatched',
      copy: film(),
      include: [[UNWATCHED]],
      exclude: [],
      unknown: ['watched'],
    },
    {
      name: 'two unknown facts',
      copy: film(),
      include: [[MONITORED]],
      exclude: [[WATCHED], [HAS_ISSUE]],
      unknown: ['watched', 'hasIssue'],
    },
    {
      name: 'one of two unknown',
      copy: film(SEERR_NO_ISSUE),
      include: [[MONITORED]],
      exclude: [[WATCHED], [HAS_ISSUE]],
      unknown: ['watched'],
    },
    {
      name: 'never wanted (film unmonitored)',
      copy: copyOf(1, 1, { monitored: false, hasFile: true }),
      include: [[MONITORED]],
      exclude: [[WATCHED]],
      unknown: [],
    },
    {
      name: 'excluded anyway (film has no file)',
      copy: copyOf(1, 1, { monitored: true, hasFile: false }),
      include: [[MONITORED]],
      exclude: [[WATCHED], [NO_FILE]],
      unknown: [],
    },
    {
      name: 'excluded anyway by a known issue',
      copy: film(SEERR_ISSUE),
      include: [[MONITORED]],
      exclude: [[WATCHED], [HAS_ISSUE]],
      unknown: [],
    },
    {
      name: 'everything known',
      copy: film(PLEX_NEVER_WATCHED),
      include: [[MONITORED]],
      exclude: [[WATCHED]],
      unknown: [],
    },
  ];

  it.each(LEFT_OUT_CASES)('left out: $name', ({ copy, include, exclude, unknown }) => {
    const left = engine.leftOut([copy], { contentType: 'movie', include, exclude });

    expect(left.map((l) => l.unknown)).toEqual(unknown.length > 0 ? [unknown] : []);
  });

  it('never both selects a title and leaves it out', () => {
    for (const { copy, include, exclude } of LEFT_OUT_CASES) {
      const conditions = { contentType: 'movie' as const, include, exclude };
      const selected = engine.select([copy], conditions).map((s) => s.mediaIdentityId);
      const left = engine.leftOut([copy], conditions).map((l) => l.mediaIdentityId);

      expect(selected.filter((id) => left.includes(id))).toEqual([]);
    }
  });

  it('names a rule used by two queries once', () => {
    const left = engine.leftOut([film()], {
      contentType: 'movie',
      include: [[UNWATCHED]],
      exclude: [[WATCHED, NO_FILE]],
    });

    expect(left.map((l) => l.unknown)).toEqual([['watched']]);
  });
});
