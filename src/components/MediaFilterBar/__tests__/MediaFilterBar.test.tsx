import '@testing-library/jest-dom/vitest';
import {
  instanceOption,
  type ServedOptions,
  servedWith,
  textOptions,
} from '@app/components/MediaFilterBar/servedRules';
import type { MediaRuleDescriptor } from '@contract/media';
import { type ContentType, type Filter, FilterSchema, RuleKeys } from '@contract/schemas';
import { fireEvent, render, screen, setupUser, within } from '@tests/helpers/component';
import { describe, expect, it, vi } from 'vitest';
import type { MediaFilterBarProps } from '../index';
import { MediaFilterBar } from '../index';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

// Mirrors MEDIA_RULES (server/modules/media/ruleRegistry.ts). `rulesFor()` serves
// every rule, naming it supplied the way GET /api/rules does for the configured types.
/** A descriptor plus the providers that produce it — only so `rulesFor` can say
 *  which content types the fixture is supplied for. Never on the wire. */
type GatedRule = MediaRuleDescriptor & { providers: readonly string[] };

const ALL_RULES: GatedRule[] = [
  {
    key: 'title',
    label: 'Title',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string',
    providers: ['RADARR', 'SONARR'],
  },
  {
    key: 'year',
    label: 'Year',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    heldRange: { min: 1990, max: 2024 },
    providers: ['RADARR', 'SONARR'],
  },
  {
    key: 'watched',
    label: 'Watched',
    group: 'Play History',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'boolean',
    valueLabels: { true: 'Watched', false: 'Unwatched' },
    providers: ['TAUTULLI', 'PLEX'],
  },
  {
    key: 'addedDaysAgo',
    label: 'Added',
    group: 'Library',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    providers: ['RADARR', 'SONARR'],
  },
  {
    key: 'sizeOnDiskGb',
    label: 'Size (GB)',
    group: 'Library',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    providers: ['RADARR', 'SONARR'],
  },
  {
    key: 'hasFile',
    label: 'Has file',
    group: 'Library',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'boolean',
    valueLabels: { true: 'Downloaded', false: 'Missing' },
    providers: ['RADARR'],
  },
  {
    key: 'tagIds',
    label: 'Movie Tags',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'instance-ids',
    options: [],
    providers: ['RADARR'],
  },
  {
    key: 'qualityProfileIds',
    label: 'Movie Quality',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'instance-ids',
    options: [],
    providers: ['RADARR'],
  },
  {
    key: 'genres',
    label: 'Movie Genres',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string-list',
    options: [],
    providers: ['RADARR'],
  },
  {
    key: 'imdbRating',
    label: 'IMDB Rating',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['RADARR'],
  },
  {
    key: 'studio',
    label: 'Movie Studio',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX'],
  },
  {
    key: 'monitored',
    label: 'Monitored',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'boolean',
    valueLabels: { true: 'Monitored', false: 'Unmonitored' },
    providers: ['SONARR'],
  },
  {
    key: 'seriesStatus',
    label: 'Status',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'string',
    options: [
      { value: 'continuing', label: 'Continuing' },
      { value: 'ended', label: 'Ended' },
    ],
    shortLabel: 'Status',
    providers: ['SONARR'],
  },
  {
    key: 'tagIds',
    label: 'Series Tags',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'instance-ids',
    options: [],
    providers: ['SONARR'],
  },
  {
    key: 'qualityProfileIds',
    label: 'Series Quality',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'instance-ids',
    options: [],
    providers: ['SONARR'],
  },
  {
    key: 'genres',
    label: 'Series Genres',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'string-list',
    options: [],
    providers: ['SONARR'],
  },
  {
    key: 'seriesType',
    label: 'Type',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'string',
    options: [
      { value: 'standard', label: 'Standard' },
      { value: 'anime', label: 'Anime' },
      { value: 'daily', label: 'Daily' },
    ],
    shortLabel: 'Type',
    providers: ['SONARR'],
  },
  {
    key: 'network',
    label: 'Network',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'string-list',
    options: [],
    providers: ['SONARR'],
  },
  {
    key: 'studio',
    label: 'Series Studio',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX'],
  },
  {
    key: 'communityRating',
    label: 'Sonarr Rating',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'range',
    providers: ['SONARR'],
  },
  {
    key: 'ended',
    label: 'Ended',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'boolean',
    valueLabels: { true: 'Finished', false: 'Running' },
    providers: ['SONARR'],
  },
  {
    key: 'lastAiredDaysAgo',
    label: 'Last Aired',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'range',
    providers: ['SONARR'],
  },
  {
    key: 'episodePercentage',
    label: '% Episodes',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'range',
    providers: ['SONARR'],
  },
  {
    key: 'productionStatus',
    label: 'Production status',
    group: 'Metadata',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string',
    options: [
      { value: 'Released', label: 'Released' },
      { value: 'In Production', label: 'In Production' },
      { value: 'Ended', label: 'Ended' },
      { value: 'Returning Series', label: 'Returning Series' },
      { value: 'Canceled', label: 'Canceled' },
    ],
    shortLabel: 'Status',
    providers: ['TMDB'],
  },
  {
    key: 'requestStatus',
    label: 'Status',
    group: 'Requests',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string',
    options: [
      { value: 'pending', label: 'Pending' },
      { value: 'approved', label: 'Approved' },
      { value: 'declined', label: 'Declined' },
      { value: 'failed', label: 'Failed' },
      { value: 'completed', label: 'Completed' },
    ],
    shortLabel: 'Status',
    providers: ['SEERR'],
  },
  {
    key: 'hasIssue',
    label: 'Has Issue',
    group: 'Requests',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'boolean',
    valueLabels: { true: 'Has Issue', false: 'No Issue' },
    providers: ['SEERR'],
  },
  {
    key: 'lastWatchedDaysAgo',
    label: 'Last Watched',
    group: 'Play History',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    providers: ['TAUTULLI', 'PLEX'],
  },
  {
    key: 'fileContainer',
    label: 'File container',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX'],
  },
  {
    key: 'videoCodec',
    label: 'Video codec',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX'],
  },
  {
    key: 'audioCodec',
    label: 'Audio codec',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX'],
  },
  {
    key: 'fileResolution',
    label: 'File resolution',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX'],
  },
  {
    key: 'labels',
    label: 'Labels',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX', 'JELLYFIN'],
  },
  {
    key: 'fileSizeBytes',
    label: 'File size (bytes)',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    providers: ['PLEX'],
  },
  {
    key: 'releaseDaysAgo',
    label: 'Release date (days ago)',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    providers: ['PLEX'],
  },
  {
    key: 'runtimeMinutes',
    label: 'Runtime (minutes)',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['PLEX'],
  },
  {
    key: 'movieFileCount',
    label: 'Movie file count',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['RADARR'],
  },
  {
    key: 'releaseGroups',
    label: 'Release group',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string-list',
    options: [],
    providers: ['RADARR'],
  },
  {
    key: 'inCinemasDaysAgo',
    label: 'In cinemas (days ago)',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['RADARR'],
  },
  {
    key: 'physicalReleaseDaysAgo',
    label: 'Physical release (days ago)',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['RADARR'],
  },
  {
    key: 'digitalReleaseDaysAgo',
    label: 'Digital release (days ago)',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['RADARR'],
  },
  {
    key: 'collectionName',
    label: 'Collection',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string-list',
    options: [],
    providers: ['RADARR'],
  },
  {
    key: 'isAvailable',
    label: 'Available',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'boolean',
    valueLabels: { true: 'Available', false: 'Unavailable' },
    providers: ['RADARR'],
  },
  {
    key: 'radarrStatus',
    label: 'Radarr status',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string',
    options: [
      { value: 'tba', label: 'TBA' },
      { value: 'announced', label: 'Announced' },
      { value: 'inCinemas', label: 'In Cinemas' },
      { value: 'released', label: 'Released' },
      { value: 'deleted', label: 'Deleted' },
    ],
    providers: ['RADARR'],
  },
  {
    key: 'isFavorite',
    label: 'Favorite',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'boolean',
    valueLabels: { true: 'Favorited', false: 'Not Favorited' },
    providers: ['JELLYFIN'],
  },
  {
    key: 'languageProfileIds',
    label: 'Language profile',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'instance-ids',
    options: [],
    providers: ['SONARR'],
  },
];

function rulesFor(configuredTypes: Set<string>): MediaRuleDescriptor[] {
  return ALL_RULES.map(({ providers, ...descriptor }) => ({
    ...descriptor,
    suppliedFor: providers.some((sp) => configuredTypes.has(sp)) ? descriptor.contentTypes : [],
  }));
}

const NO_FILTERS: Record<ContentType, Filter[]> = { movie: [], series: [] };

/** Props for the bar, with each rule served with the options `options` states. */
type BarProps = Partial<MediaFilterBarProps> & { options?: ServedOptions };

const RICH_OPTIONS: ServedOptions = {
  movie: {
    tagIds: [instanceOption(1, '4K', 1, 'Radarr'), instanceOption(2, 'Remux', 1, 'Radarr')],
    qualityProfileIds: [
      instanceOption(1, 'HD-1080p', 1, 'Radarr'),
      instanceOption(2, 'Any', 1, 'Radarr'),
    ],
    genres: textOptions(['Action', 'Comedy', 'Drama']),
  },
  series: {
    tagIds: [instanceOption(1, 'Anime', 2, 'Sonarr'), instanceOption(2, 'Ongoing', 2, 'Sonarr')],
    qualityProfileIds: [
      instanceOption(1, 'HD-1080p', 2, 'Sonarr'),
      instanceOption(2, 'Any', 2, 'Sonarr'),
    ],
    genres: textOptions(['Crime', 'Drama', 'Sci-Fi']),
  },
  shared: {
    network: textOptions(['HBO', 'Netflix']),
    studio: textOptions(['Legendary Pictures', 'Warner Bros']),
    fileContainer: textOptions(['mkv', 'mp4']),
    videoCodec: textOptions(['h264', 'hevc']),
    audioCodec: textOptions(['aac', 'dts']),
    fileResolution: textOptions(['1080', '4k']),
    labels: textOptions(['4K', 'Favorites']),
    releaseGroups: textOptions(['SPARKS', 'RARBG']),
    collectionName: textOptions(['The Matrix Collection']),
    languageProfileIds: [
      instanceOption(1, 'English', 2, 'Sonarr'),
      instanceOption(2, 'English/Japanese', 2, 'Sonarr'),
    ],
  },
};

/** A library holding no values: every rule keeps the empty options its fixture serves. */
const NO_OPTIONS: ServedOptions = {};

function makeProps(overrides: BarProps = {}): MediaFilterBarProps {
  const {
    options = NO_OPTIONS,
    rules = rulesFor(new Set(['RADARR', 'SONARR', 'TAUTULLI'])),
    ...rest
  } = overrides;
  return { ...makeBaseProps(rest), rules: servedWith(rules, options) };
}

function makeBaseProps(overrides: Partial<MediaFilterBarProps>): MediaFilterBarProps {
  return {
    rules: [],
    filters: NO_FILTERS,
    askedFilters: overrides.filters ?? NO_FILTERS,
    onFilterChange: vi.fn(),
    onFilterType: vi.fn(),
    clearAll: vi.fn(),
    isActive: false,
    mobileOpen: false,
    onMobileClose: vi.fn(),
    ...overrides,
  };
}

/** Each content type's filters: `shared` values apply to both, `movie` and `series` to their own. */
function filtersWith(patch: {
  shared?: Record<string, Filter['value']>;
  movie?: Record<string, Filter['value']>;
  series?: Record<string, Filter['value']>;
}): Record<ContentType, Filter[]> {
  const entries = (values: Record<string, Filter['value']> = {}) =>
    Object.entries(values).map(([ruleKey, value]) => FilterSchema.parse({ ruleKey, value }));
  return {
    movie: [...entries(patch.shared), ...entries(patch.movie)],
    series: [...entries(patch.shared), ...entries(patch.series)],
  };
}

/** Matches the descriptor of the rule a change was made to. */
const ruleKeyed = (key: string) => expect.objectContaining({ key });

function propsFor(configuredTypes: string[]): Partial<MediaFilterBarProps> {
  const types = new Set(configuredTypes);
  return { rules: rulesFor(types) };
}

/** Opens the "Add filter" picker and selects the rule with the given label —
 *  the add-filter pattern's controls only render once added (or already
 *  active), so most tests need this before asserting a control is present.
 *  The desktop bar's trigger stays mounted (just CSS-hidden) even when the
 *  mobile dialog is open, so mobile tests must pass `within(dialog)` to
 *  disambiguate the two "Add filter" triggers. */
async function addFilter(
  user: ReturnType<typeof setupUser>,
  label: string | RegExp,
  scope: Pick<typeof screen, 'getByRole'> = screen
) {
  await user.click(scope.getByRole('button', { name: /add filter/i }));
  await user.click(scope.getByRole('option', { name: label }));
}

// ─── Desktop bar — visibility ─────────────────────────────────────────────────

describe('MediaFilterBar — desktop bar renders', () => {
  it('renders the title search input', () => {
    render(<MediaFilterBar {...makeProps()} />);
    expect(screen.getByRole('searchbox', { name: /filter by title/i })).toBeInTheDocument();
  });

  it('renders a search landmark', () => {
    render(<MediaFilterBar {...makeProps()} />);
    expect(screen.getByRole('search', { name: /filter media library/i })).toBeInTheDocument();
  });

  it('does not show "Clear all" when isActive is false', () => {
    render(<MediaFilterBar {...makeProps({ isActive: false })} />);
    expect(screen.queryByRole('button', { name: /clear all/i })).not.toBeInTheDocument();
  });

  it('shows "Clear all" button when isActive is true', () => {
    render(<MediaFilterBar {...makeProps({ isActive: true })} />);
    expect(screen.getByRole('button', { name: /clear all/i })).toBeInTheDocument();
  });
});

// ─── Provider gating ──────────────────────────────────────────────────────────

describe('MediaFilterBar — provider gating', () => {
  it('renders movie filters when RADARR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ ...propsFor(['RADARR']), options: NO_OPTIONS })} />);
    await addFilter(user, /has file/i);
    expect(screen.getByRole('button', { name: /downloaded/i })).toBeInTheDocument();
  });

  it('renders series filters when SONARR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ ...propsFor(['SONARR']), options: NO_OPTIONS })} />);
    await addFilter(user, 'Monitored');
    expect(screen.getByRole('button', { name: 'Monitored' })).toBeInTheDocument();
  });

  it('renders tautulli watched filter when TAUTULLI is configured', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({ ...propsFor(['RADARR', 'TAUTULLI']), options: NO_OPTIONS })}
      />
    );
    await addFilter(user, 'Watched');
    expect(screen.getByRole('button', { name: 'Watched' })).toBeInTheDocument();
  });

  it('does not render movie filters when RADARR is not configured', () => {
    render(<MediaFilterBar {...makeProps({ ...propsFor(['SONARR']), options: NO_OPTIONS })} />);
    expect(screen.queryByRole('button', { name: /downloaded/i })).not.toBeInTheDocument();
  });

  it('does not render series filters when SONARR is not configured', () => {
    render(<MediaFilterBar {...makeProps({ ...propsFor(['RADARR']), options: NO_OPTIONS })} />);
    expect(screen.queryByRole('button', { name: /monitored/i })).not.toBeInTheDocument();
  });

  it('does not render tautulli filter when TAUTULLI is not configured', () => {
    render(
      <MediaFilterBar {...makeProps({ ...propsFor(['RADARR', 'SONARR']), options: NO_OPTIONS })} />
    );
    expect(screen.queryByRole('button', { name: /watched/i })).not.toBeInTheDocument();
  });

  it('renders a shared rule whose sole active supplier is JELLYFIN, reachable via Add filter', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ ...propsFor(['JELLYFIN']), options: NO_OPTIONS })} />);
    await addFilter(user, 'Favorite');
    expect(screen.getByRole('button', { name: 'Favorited' })).toBeInTheDocument();
  });

  it('renders a Plex+Jellyfin shared rule when only JELLYFIN is configured', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          ...propsFor(['JELLYFIN']),
          options: {
            ...RICH_OPTIONS,
            shared: { ...RICH_OPTIONS.shared, labels: textOptions(['Anime']) },
          },
        })}
      />
    );
    await addFilter(user, 'Labels');
    expect(screen.getByRole('button', { name: 'Labels' })).toBeInTheDocument();
  });
});

describe('MediaFilterBar — supplied rules', () => {
  it('shows a control only for rules supplied for the tab on screen', async () => {
    const watched = ALL_RULES.find((r) => r.key === 'watched')!;
    const hasFile = ALL_RULES.find((r) => r.key === 'hasFile')!;
    const rules: MediaRuleDescriptor[] = [
      { ...watched, suppliedFor: ['series'] },
      { ...hasFile, suppliedFor: ['movie', 'series'] },
    ];
    const user = setupUser();
    const { rerender } = render(
      <MediaFilterBar {...makeProps({ rules, activeTab: 'movie', options: NO_OPTIONS })} />
    );

    await user.click(screen.getByRole('button', { name: /add filter/i }));
    expect(screen.queryByRole('option', { name: 'Watched' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /has file/i })).toBeInTheDocument();

    rerender(
      <MediaFilterBar {...makeProps({ rules, activeTab: 'series', options: NO_OPTIONS })} />
    );
    expect(screen.getByRole('option', { name: 'Watched' })).toBeInTheDocument();
  });
});

// ─── activeTab gating ─────────────────────────────────────────────────────────

describe('MediaFilterBar — activeTab prop', () => {
  it('shows only movie filters when activeTab is movies', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          ...propsFor(['RADARR', 'SONARR']),
          activeTab: 'movie',
          options: NO_OPTIONS,
        })}
      />
    );
    await addFilter(user, /has file/i);
    expect(screen.getByRole('button', { name: /downloaded/i })).toBeInTheDocument();
    // Series-only rules aren't even offered by the picker while on the movies tab.
    expect(screen.queryByRole('option', { name: 'Monitored' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /monitored/i })).not.toBeInTheDocument();
  });

  it('hides movie-only filters when activeTab is series', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          ...propsFor(['RADARR', 'SONARR']),
          activeTab: 'series',
          options: NO_OPTIONS,
        })}
      />
    );
    await addFilter(user, 'Monitored');
    // Movie-only rules aren't offered on the series tab; shared rules are.
    expect(screen.queryByRole('option', { name: /imdb rating/i })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /has file/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Monitored' })).toBeInTheDocument();
  });
});

// ─── Multi-select dropdowns ───────────────────────────────────────────────────

describe('MediaFilterBar — multi-value controls', () => {
  it('renders movie tags dropdown when radarr tags are present', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ options: RICH_OPTIONS })} />);
    await addFilter(user, /movie tags/i);
    expect(screen.getByRole('button', { name: /movie tags/i })).toBeInTheDocument();
  });

  it('renders series tags dropdown when sonarr tags are present', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ options: RICH_OPTIONS })} />);
    await addFilter(user, /series tags/i);
    expect(screen.getByRole('button', { name: /series tags/i })).toBeInTheDocument();
  });

  it('renders movie genres dropdown when movie genres are present', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ options: RICH_OPTIONS })} />);
    await addFilter(user, /movie genres/i);
    expect(screen.getByRole('button', { name: /movie genres/i })).toBeInTheDocument();
  });

  it('renders network dropdown when networks are present', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ options: RICH_OPTIONS })} />);
    await addFilter(user, /network/i);
    expect(screen.getByRole('button', { name: /network/i })).toBeInTheDocument();
  });

  it('renders movie studio dropdown when studio options are present', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          options: RICH_OPTIONS,
          rules: rulesFor(new Set(['RADARR', 'SONARR', 'TAUTULLI', 'PLEX'])),
        })}
      />
    );
    await addFilter(user, /movie studio/i);
    expect(screen.getByRole('button', { name: /movie studio/i })).toBeInTheDocument();
  });

  it('renders file container dropdown when file container options are present', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          options: RICH_OPTIONS,
          rules: rulesFor(new Set(['RADARR', 'SONARR', 'TAUTULLI', 'PLEX'])),
        })}
      />
    );
    await addFilter(user, /file container/i);
    expect(screen.getByRole('button', { name: /file container/i })).toBeInTheDocument();
  });

  it('renders labels dropdown when label options are present', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          options: RICH_OPTIONS,
          rules: rulesFor(new Set(['RADARR', 'SONARR', 'TAUTULLI', 'PLEX'])),
        })}
      />
    );
    await addFilter(user, 'Labels');
    expect(screen.getByRole('button', { name: 'Labels' })).toBeInTheDocument();
  });

  it('renders language profile dropdown when sonarr language profiles are present', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ options: RICH_OPTIONS })} />);
    await addFilter(user, /language profile/i);
    expect(screen.getByRole('button', { name: /language profile/i })).toBeInTheDocument();
  });

  it('opens the dropdown menu on click', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ options: RICH_OPTIONS })} />);
    await addFilter(user, /movie tags/i);
    await user.click(screen.getByRole('button', { name: /movie tags/i }));
    expect(screen.getByRole('menu', { name: /movie tags/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitemcheckbox', { name: /4k/i })).toBeInTheDocument();
  });

  it('closes the dropdown on Escape', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ options: RICH_OPTIONS })} />);
    await addFilter(user, /movie tags/i);
    await user.click(screen.getByRole('button', { name: /movie tags/i }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu', { name: /movie tags/i })).not.toBeInTheDocument();
  });

  it('a picked rule with no options shows its control, saying there are none', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ options: NO_OPTIONS })} />);
    await addFilter(user, /movie tags/i);
    await user.click(screen.getByRole('button', { name: /movie tags/i }));
    expect(screen.getByRole('menu', { name: /movie tags/i })).toHaveTextContent(
      /none in the library as of the last refresh/i
    );
  });

  it('a picked rule with no options shows its control on mobile, saying there are none', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ mobileOpen: true, options: NO_OPTIONS })} />);
    const dialog = within(screen.getByRole('dialog'));
    await addFilter(user, /movie tags/i, dialog);
    await user.click(dialog.getByRole('button', { name: /movie tags/i }));
    expect(dialog.getByRole('menu', { name: /movie tags/i })).toHaveTextContent(
      /none in the library as of the last refresh/i
    );
  });

  it("removing a picked rule's chip returns the rule to the filter picker", async () => {
    const user = setupUser();
    const onFilterChange = vi.fn();
    const { rerender } = render(<MediaFilterBar {...makeProps({ onFilterChange })} />);
    await addFilter(user, 'Has file');
    const downloaded = filtersWith({ shared: { [RuleKeys.hasFile]: true } });
    rerender(
      <MediaFilterBar {...makeProps({ onFilterChange, isActive: true, filters: downloaded })} />
    );
    await user.click(screen.getByRole('button', { name: 'Remove filter: Downloaded' }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('hasFile'), undefined);
    rerender(<MediaFilterBar {...makeProps({ onFilterChange })} />);
    await user.click(screen.getByRole('button', { name: /add filter/i }));
    expect(screen.getByRole('option', { name: 'Has file' })).toBeInTheDocument();
  });

  it('lists a rule with no options in the filter picker', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ options: NO_OPTIONS })} />);
    await user.click(screen.getByRole('button', { name: /add filter/i }));
    expect(screen.getByRole('option', { name: /movie tags/i })).toBeInTheDocument();
  });

  it('keeps a range filter that was opened and closed with nothing entered', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ onFilterChange })} />);
    await user.click(screen.getByRole('button', { name: 'Year filter' }));
    await user.click(document.body);
    expect(onFilterChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Year filter' })).toBeInTheDocument();
  });

  it('applies both ends of a range together, keeping the minimum', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ onFilterChange })} />);
    await user.click(screen.getByRole('button', { name: 'Year filter' }));
    await user.type(screen.getByLabelText('From'), '2');
    await user.type(screen.getByLabelText('To'), '7');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onFilterChange).toHaveBeenCalledTimes(1);
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('year'), { min: 2, max: 7 });
  });

  it('calls onFilterChange when a tag is selected', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ options: RICH_OPTIONS, onFilterChange })} />);
    await addFilter(user, /movie tags/i);
    await user.click(screen.getByRole('button', { name: /movie tags/i }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: /4k/i }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('tagIds'), [{ providerId: 1, id: 1 }]);
  });

  it('deselects a tag by clicking it again', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          options: RICH_OPTIONS,
          onFilterChange,
          filters: filtersWith({ movie: { [RuleKeys.tagIds]: [{ providerId: 1, id: 1 }] } }),
        })}
      />
    );
    await user.click(screen.getByRole('button', { name: /movie tags, 1 selected/i }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: /4k/i }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('tagIds'), undefined);
  });
});

// ─── Multi-value rules — grouping, qualification, keyboard ────────────────────

const TWO_RADARR_OPTIONS: ServedOptions = {
  movie: {
    tagIds: [
      instanceOption(10, 'Remux', 1, 'Radarr 4K'),
      instanceOption(11, 'HDR', 1, 'Radarr 4K'),
      instanceOption(20, 'Kids', 3, 'Radarr Standard'),
    ],
    genres: textOptions(['Action', 'Comedy', 'Drama']),
  },
};

describe('MediaFilterBar — multi-value rules across several instances', () => {
  const twoRadarrProps = (overrides: BarProps = {}) =>
    makeProps({
      rules: makeProps().rules,
      options: TWO_RADARR_OPTIONS,
      ...overrides,
    });

  it('lists options under their instance and stores a single-instance selection with its instance', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(<MediaFilterBar {...twoRadarrProps({ onFilterChange })} />);
    await addFilter(user, /movie tags/i);
    await user.click(screen.getByRole('button', { name: /movie tags/i }));
    const menu = screen.getByRole('menu', { name: /movie tags/i });
    expect(within(menu).getByText('Radarr 4K')).toBeInTheDocument();
    expect(within(menu).getByText('Radarr Standard')).toBeInTheDocument();
    await user.click(within(menu).getByRole('menuitemcheckbox', { name: /kids/i }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('tagIds'), [{ providerId: 3, id: 20 }]);
  });

  it('keeps a tag ticked in each of two instances that both mint the same number', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...twoRadarrProps({
          onFilterChange,
          options: {
            movie: {
              tagIds: [
                instanceOption(3, 'Kids', 1, 'Radarr A'),
                instanceOption(5, '4K', 1, 'Radarr A'),
                instanceOption(3, 'Anime', 2, 'Radarr B'),
                instanceOption(5, 'Keep', 2, 'Radarr B'),
              ],
            },
          },
          filters: filtersWith({ movie: { [RuleKeys.tagIds]: [{ providerId: 1, id: 3 }] } }),
        })}
      />
    );
    await user.click(screen.getByRole('button', { name: /movie tags, 1 selected/i }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: /keep/i }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('tagIds'), [
      { providerId: 1, id: 3 },
      { providerId: 2, id: 5 },
    ]);
  });

  it('shows a chosen tag its rule no longer lists, marked unlisted under its instance, and unticks it', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...twoRadarrProps({
          onFilterChange,
          options: {
            movie: {
              tagIds: [
                instanceOption(3, 'Kids', 1, 'Radarr A'),
                instanceOption(5, 'Keep', 2, 'Radarr B'),
              ],
            },
          },
          filters: filtersWith({
            movie: {
              [RuleKeys.tagIds]: [
                { providerId: 1, id: 3 },
                { providerId: 1, id: 9 },
              ],
            },
          }),
        })}
      />
    );
    await user.click(screen.getByRole('button', { name: /movie tags, 2 selected/i }));
    const menu = screen.getByRole('menu', { name: /movie tags/i });
    const unlisted = within(menu).getByRole('menuitemcheckbox', { name: /unlisted/i });
    expect(unlisted).toBeChecked();
    expect(unlisted).toHaveTextContent('9');
    const headingA = within(menu).getByText('Radarr A');
    const headingB = within(menu).getByText('Radarr B');
    expect(
      headingA.compareDocumentPosition(unlisted) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      unlisted.compareDocumentPosition(headingB) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    await user.click(unlisted);
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('tagIds'), [{ providerId: 1, id: 3 }]);
  });

  it('shows no instance headings when every tag the control lists comes from one instance', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...twoRadarrProps({
          options: {
            movie: {
              tagIds: [
                instanceOption(3, 'Kids', 1, 'Radarr A'),
                instanceOption(5, '4K', 1, 'Radarr A'),
              ],
            },
          },
        })}
      />
    );
    await addFilter(user, /movie tags/i);
    await user.click(screen.getByRole('button', { name: /movie tags/i }));
    const menu = screen.getByRole('menu', { name: /movie tags/i });
    expect(within(menu).getByRole('menuitemcheckbox', { name: /kids/i })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitemcheckbox', { name: /4k/i })).toBeInTheDocument();
    expect(within(menu).queryByText('Radarr A')).not.toBeInTheDocument();
    expect(within(menu).queryByText('Radarr B')).not.toBeInTheDocument();
  });

  it('lists two instances with the same name in separate groups', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...twoRadarrProps({
          options: {
            movie: {
              tagIds: [
                instanceOption(3, 'Kids', 1, 'Radarr'),
                instanceOption(5, 'Keep', 2, 'Radarr'),
              ],
            },
          },
        })}
      />
    );
    await addFilter(user, /movie tags/i);
    await user.click(screen.getByRole('button', { name: /movie tags/i }));
    const menu = screen.getByRole('menu', { name: /movie tags/i });
    const [first, second] = within(menu).getAllByText('Radarr');
    expect(within(menu).getAllByText('Radarr')).toHaveLength(2);
    const kids = within(menu).getByRole('menuitemcheckbox', { name: /kids/i });
    const keep = within(menu).getByRole('menuitemcheckbox', { name: /keep/i });
    const follows = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(first, kids)).toBe(true);
    expect(follows(kids, second)).toBe(true);
    expect(follows(second, keep)).toBe(true);
  });

  it('lists a chosen tag whose instance lists no other tag under a heading that names no instance', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...twoRadarrProps({
          options: {
            movie: {
              tagIds: [
                instanceOption(3, 'Kids', 1, 'Radarr A'),
                instanceOption(5, 'Keep', 2, 'Radarr B'),
              ],
            },
          },
          filters: filtersWith({
            movie: {
              [RuleKeys.tagIds]: [
                { providerId: 1, id: 3 },
                { providerId: 7, id: 9 },
              ],
            },
          }),
        })}
      />
    );
    await user.click(screen.getByRole('button', { name: /movie tags, 2 selected/i }));
    const menu = screen.getByRole('menu', { name: /movie tags/i });
    const unlisted = within(menu).getByRole('menuitemcheckbox', { name: /unlisted/i });
    const group = unlisted.closest('[role="group"]');
    expect(group).not.toBeNull();
    const heading = group?.getAttribute('aria-label');
    expect(heading).toBeTruthy();
    expect(heading).not.toBe('Radarr A');
    expect(heading).not.toBe('Radarr B');
  });

  it('does not group options with a single instance', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          rules: makeProps().rules,
          options: RICH_OPTIONS,
          onFilterChange,
        })}
      />
    );
    await addFilter(user, /movie tags/i);
    await user.click(screen.getByRole('button', { name: /movie tags/i }));
    expect(screen.queryByText('Radarr')).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitemcheckbox', { name: /4k/i }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('tagIds'), [{ providerId: 1, id: 1 }]);
  });

  it('shows a chosen genre no title holds any more, marked unlisted, and unticks it', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          options: { movie: { genres: textOptions(['Drama, Romance', 'Comedy']) } },
          onFilterChange,
          filters: filtersWith({ movie: { [RuleKeys.genres]: ['Drama, Romance', 'Western'] } }),
        })}
      />
    );
    await user.click(screen.getByRole('button', { name: /movie genres, 2 selected/i }));
    const western = screen.getByRole('menuitemcheckbox', {
      name: /western.*unlisted|unlisted.*western/i,
    });
    expect(western).toBeChecked();
    await user.click(western);
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('genres'), ['Drama, Romance']);
  });

  it('counts a chosen name holding a comma as one on its chip', () => {
    render(
      <MediaFilterBar
        {...makeProps({
          isActive: true,
          filters: filtersWith({
            movie: {
              [RuleKeys.collectionName]: ['Crouching Tiger, Hidden Dragon Collection'],
            },
          }),
        })}
      />
    );
    const chips = within(screen.getByRole('list', { name: /active filters/i }));
    expect(chips.getByRole('button', { name: /^Remove filter: .* · 1$/ })).toBeInTheDocument();
  });

  it('hands on the chosen names as a list, and undefined when emptied', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    const { rerender } = render(<MediaFilterBar {...twoRadarrProps({ onFilterChange })} />);
    await addFilter(user, /movie genres/i);
    await user.click(screen.getByRole('button', { name: /movie genres/i }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: /comedy/i }));
    expect(onFilterChange).toHaveBeenLastCalledWith(ruleKeyed('genres'), ['Comedy']);
    rerender(
      <MediaFilterBar
        {...twoRadarrProps({
          onFilterChange,
          filters: filtersWith({ movie: { [RuleKeys.genres]: ['Comedy'] } }),
        })}
      />
    );
    await user.click(screen.getByRole('menuitemcheckbox', { name: /comedy/i }));
    expect(onFilterChange).toHaveBeenLastCalledWith(ruleKeyed('genres'), undefined);
  });

  it('is operable from the keyboard', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(<MediaFilterBar {...twoRadarrProps({ onFilterChange })} />);
    await addFilter(user, /movie tags/i);
    const trigger = screen.getByRole('button', { name: /movie tags/i });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemcheckbox', { name: /remux/i })).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('menuitemcheckbox', { name: /kids/i })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onFilterChange).toHaveBeenLastCalledWith(ruleKeyed('tagIds'), [
      { providerId: 3, id: 20 },
    ]);
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(trigger).toHaveFocus();
    await user.keyboard('{ArrowDown}{Escape}');
    expect(screen.queryByRole('menu', { name: /movie tags/i })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});

// ─── Title search input ───────────────────────────────────────────────────────

describe('MediaFilterBar — title input', () => {
  it('shows the current title value', () => {
    render(
      <MediaFilterBar
        {...makeProps({ filters: filtersWith({ shared: { [RuleKeys.title]: 'batman' } }) })}
      />
    );
    expect(screen.getByRole('searchbox', { name: /filter by title/i })).toHaveValue('batman');
  });

  it('hands what is typed in the title box on as typing', () => {
    const onFilterType = vi.fn();
    render(<MediaFilterBar {...makeProps({ onFilterType })} />);
    fireEvent.change(screen.getByRole('searchbox', { name: /filter by title/i }), {
      target: { value: 'matrix' },
    });
    expect(onFilterType).toHaveBeenCalledWith(ruleKeyed('title'), 'matrix');
  });
});

// ─── Clear all ────────────────────────────────────────────────────────────────

describe('MediaFilterBar — clearAll', () => {
  it('calls clearAll when the button is clicked', async () => {
    const clearAll = vi.fn();
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ isActive: true, clearAll })} />);
    await user.click(screen.getByRole('button', { name: /clear all/i }));
    expect(clearAll).toHaveBeenCalledOnce();
  });
});

// ─── Active-conditions summary row ────────────────────────────────────────────

describe('MediaFilterBar — active conditions summary', () => {
  it('does not render the summary row when inactive', () => {
    render(<MediaFilterBar {...makeProps({ isActive: false })} />);
    expect(screen.queryByText(/filtering by/i)).not.toBeInTheDocument();
  });

  it('summarises active filters as a labelled count', () => {
    render(
      <MediaFilterBar
        {...makeProps({
          isActive: true,
          filters: filtersWith({
            shared: { [RuleKeys.hasFile]: true, [RuleKeys.year]: { min: 2010 } },
          }),
        })}
      />
    );
    // hasFile=Downloaded + Year → 2 conditions
    expect(screen.getByText(/filtering by 2 conditions/i)).toBeInTheDocument();
  });

  it('lists only the filters that apply to the tab on screen', () => {
    render(
      <MediaFilterBar
        {...makeProps({
          isActive: true,
          activeTab: 'movie',
          filters: filtersWith({
            movie: { [RuleKeys.hasFile]: true },
            series: { [RuleKeys.monitored]: true },
          }),
        })}
      />
    );
    expect(screen.getByText(/filtering by 1 condition$/i)).toBeInTheDocument();
  });

  it('uses the singular noun for a single condition', () => {
    render(
      <MediaFilterBar
        {...makeProps({
          isActive: true,
          filters: filtersWith({ shared: { [RuleKeys.hasFile]: true } }),
        })}
      />
    );
    expect(screen.getByText(/filtering by 1 condition$/i)).toBeInTheDocument();
  });

  it('renders a removable chip per active condition that clears just that filter', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          isActive: true,
          filters: filtersWith({
            shared: { [RuleKeys.hasFile]: true, [RuleKeys.year]: { min: 2010 } },
          }),
          onFilterChange,
        })}
      />
    );

    await user.click(screen.getByRole('button', { name: /remove filter: downloaded/i }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('hasFile'), undefined);
    expect(onFilterChange).not.toHaveBeenCalledWith(ruleKeyed('year'), undefined);
  });

  it('clears both ends of a range filter from its chip', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          isActive: true,
          filters: filtersWith({ shared: { [RuleKeys.year]: { min: 2010, max: 2020 } } }),
          onFilterChange,
        })}
      />
    );

    await user.click(screen.getByRole('button', { name: /remove filter: year/i }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('year'), undefined);
  });

  it('shows the Save as query action only when onSaveQuery is provided', () => {
    const onSaveQuery = vi.fn();
    const { rerender } = render(
      <MediaFilterBar
        {...makeProps({
          isActive: true,
          filters: filtersWith({ shared: { [RuleKeys.hasFile]: true } }),
        })}
      />
    );
    expect(screen.queryByRole('button', { name: /save as query/i })).not.toBeInTheDocument();

    rerender(
      <MediaFilterBar
        {...makeProps({
          isActive: true,
          filters: filtersWith({ shared: { [RuleKeys.hasFile]: true } }),
          onSaveQuery,
        })}
      />
    );
    expect(screen.getByRole('button', { name: /save as query/i })).toBeInTheDocument();
  });
});

// ─── Mobile bottom sheet ──────────────────────────────────────────────────────

describe('MediaFilterBar — mobile sheet', () => {
  it('does not render the mobile dialog when mobileOpen is false', () => {
    render(<MediaFilterBar {...makeProps({ mobileOpen: false })} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders the mobile dialog when mobileOpen is true', () => {
    render(<MediaFilterBar {...makeProps({ mobileOpen: true })} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Filters')).toBeInTheDocument();
  });

  it('renders Done button in mobile dialog', () => {
    render(<MediaFilterBar {...makeProps({ mobileOpen: true })} />);
    expect(screen.getByRole('button', { name: /done/i })).toBeInTheDocument();
  });

  it('calls onMobileClose when Done is clicked', async () => {
    const onMobileClose = vi.fn();
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ mobileOpen: true, onMobileClose })} />);
    await user.click(screen.getByRole('button', { name: /done/i }));
    expect(onMobileClose).toHaveBeenCalledOnce();
  });

  it('calls onMobileClose on Escape key', async () => {
    const onMobileClose = vi.fn();
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ mobileOpen: true, onMobileClose })} />);
    await user.keyboard('{Escape}');
    expect(onMobileClose).toHaveBeenCalledOnce();
  });

  it('names Add filter once in the mobile dialog', () => {
    render(<MediaFilterBar {...makeProps({ mobileOpen: true, ...propsFor(['RADARR']) })} />);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByRole('heading', { name: 'Add filter' })).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole('button', { name: /^add filter/i })).toHaveLength(1);
  });

  it('shows Clear all in mobile dialog when isActive', () => {
    render(<MediaFilterBar {...makeProps({ mobileOpen: true, isActive: true })} />);
    expect(screen.getAllByRole('button', { name: /clear all/i }).length).toBeGreaterThan(0);
  });

  it('renders movie chips section in mobile dialog when RADARR configured', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({ mobileOpen: true, ...propsFor(['RADARR']), options: NO_OPTIONS })}
      />
    );
    await addFilter(user, /imdb rating/i, within(screen.getByRole('dialog')));
    expect(screen.getByRole('heading', { name: 'Movies' })).toBeInTheDocument();
  });

  it('renders series chips section in mobile dialog when SONARR configured', async () => {
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({ mobileOpen: true, ...propsFor(['SONARR']), options: NO_OPTIONS })}
      />
    );
    await addFilter(user, 'Monitored', within(screen.getByRole('dialog')));
    expect(screen.getByRole('heading', { name: 'Series' })).toBeInTheDocument();
  });
});

// ─── OptionFilter integration ─────────────────────────────────────────────────

describe('MediaFilterBar — OptionFilter interactions', () => {
  it('calls onFilterChange when a movie file-status option is clicked', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({ ...propsFor(['RADARR']), options: NO_OPTIONS, onFilterChange })}
      />
    );
    await addFilter(user, /has file/i);
    await user.click(screen.getByRole('button', { name: /downloaded/i }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('hasFile'), true);
  });

  it('clears hasFile when clicking the active option again', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          ...propsFor(['RADARR']),
          options: NO_OPTIONS,
          onFilterChange,
          filters: filtersWith({ shared: { [RuleKeys.hasFile]: true } }),
        })}
      />
    );
    await user.click(screen.getByRole('button', { name: /downloaded/i }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('hasFile'), undefined);
  });

  const WITHOUT_DAILY: ServedOptions = {
    series: {
      seriesType: [
        { value: 'standard', label: 'Standard' },
        { value: 'anime', label: 'Anime' },
      ],
    },
  };

  it('shows a chosen option its rule no longer lists, marked unlisted, and clears it', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({
          options: WITHOUT_DAILY,
          onFilterChange,
          isActive: true,
          filters: filtersWith({ series: { [RuleKeys.seriesType]: 'daily' } }),
        })}
      />
    );
    // The control's option, not the condition chip that also names it.
    const unlisted = screen.getByRole('button', { name: /^daily.*unlisted/i });
    expect(unlisted).toHaveAttribute('aria-pressed', 'true');
    expect(unlisted).toHaveTextContent(/daily/i);
    await user.click(unlisted);
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('seriesType'), undefined);
  });

  it('lists only its options when nothing is chosen', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ options: WITHOUT_DAILY })} />);
    await addFilter(user, 'Type');
    expect(screen.getByRole('button', { name: 'Standard' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anime' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /daily|unlisted|undefined/i })
    ).not.toBeInTheDocument();
  });

  it('calls onFilterChange when a series status option is clicked', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({ ...propsFor(['SONARR']), options: NO_OPTIONS, onFilterChange })}
      />
    );
    await addFilter(user, 'Status');
    await user.click(screen.getByRole('button', { name: /continuing/i }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('seriesStatus'), 'continuing');
  });

  it('calls onFilterChange when a watched option is clicked', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({ ...propsFor(['TAUTULLI']), options: NO_OPTIONS, onFilterChange })}
      />
    );
    await addFilter(user, 'Watched');
    await user.click(screen.getByRole('button', { name: /unwatched/i }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed(RuleKeys.watched), false);
  });
});

// ─── Predicate controls ────────────────────────────────────────────────────────

describe('MediaFilterBar — movie predicate controls', () => {
  it('renders Added filter in movies section when RADARR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps(propsFor(['RADARR']))} />);
    await addFilter(user, 'Added');
    expect(screen.getByRole('button', { name: /added/i })).toBeInTheDocument();
  });

  it('renders Size filter in movies section when RADARR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps(propsFor(['RADARR']))} />);
    await addFilter(user, /size/i);
    expect(screen.getByRole('button', { name: /size/i })).toBeInTheDocument();
  });

  it('renders IMDB Rating filter in movies section when RADARR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps(propsFor(['RADARR']))} />);
    await addFilter(user, /imdb rating/i);
    expect(screen.getByRole('button', { name: /imdb rating/i })).toBeInTheDocument();
  });

  it('does not render movie-specific filters when RADARR is not configured', () => {
    render(<MediaFilterBar {...makeProps(propsFor(['SONARR']))} />);
    expect(screen.queryByRole('button', { name: /imdb rating/i })).not.toBeInTheDocument();
  });
});

describe('MediaFilterBar — Radarr new-field controls', () => {
  it('renders movie file count range filter when RADARR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps(propsFor(['RADARR']))} />);
    await addFilter(user, /movie file count/i);
    expect(screen.getByRole('button', { name: /movie file count/i })).toBeInTheDocument();
  });

  it('renders in cinemas / physical release / digital release range filters', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps(propsFor(['RADARR']))} />);
    await addFilter(user, /in cinemas/i);
    expect(screen.getByRole('button', { name: /in cinemas/i })).toBeInTheDocument();
    await addFilter(user, /physical release/i);
    expect(screen.getByRole('button', { name: /physical release/i })).toBeInTheDocument();
    await addFilter(user, /digital release/i);
    expect(screen.getByRole('button', { name: /digital release/i })).toBeInTheDocument();
  });

  it('renders release group dropdown when release group options are present', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ ...propsFor(['RADARR']), options: RICH_OPTIONS })} />);
    await addFilter(user, /release group/i);
    expect(screen.getByRole('button', { name: /release group/i })).toBeInTheDocument();
  });

  it('renders collection dropdown when collection name options are present', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ ...propsFor(['RADARR']), options: RICH_OPTIONS })} />);
    await addFilter(user, 'Collection');
    expect(screen.getByRole('button', { name: 'Collection' })).toBeInTheDocument();
  });

  it('renders isAvailable boolean filter with Available/Unavailable labels', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps(propsFor(['RADARR']))} />);
    await addFilter(user, 'Available');
    expect(screen.getByRole('button', { name: 'Available' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unavailable' })).toBeInTheDocument();
  });

  it('calls onFilterChange when an isAvailable option is clicked', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({ ...propsFor(['RADARR']), options: NO_OPTIONS, onFilterChange })}
      />
    );
    await addFilter(user, 'Available');
    await user.click(screen.getByRole('button', { name: 'Available' }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed(RuleKeys.isAvailable), true);
  });

  it('renders radarrStatus enum options', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps(propsFor(['RADARR']))} />);
    await addFilter(user, /radarr status/i);
    expect(screen.getByRole('button', { name: 'Released' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'In Cinemas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deleted' })).toBeInTheDocument();
  });

  it('calls onFilterChange when a radarrStatus option is clicked', async () => {
    const onFilterChange = vi.fn();
    const user = setupUser();
    render(
      <MediaFilterBar
        {...makeProps({ ...propsFor(['RADARR']), options: NO_OPTIONS, onFilterChange })}
      />
    );
    await addFilter(user, /radarr status/i);
    await user.click(screen.getByRole('button', { name: 'Released' }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('radarrStatus'), 'released');
  });
});

describe('MediaFilterBar — play history controls', () => {
  it('shows Watched filter when PLEX is configured (not just TAUTULLI)', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ ...propsFor(['PLEX']), options: NO_OPTIONS })} />);
    await addFilter(user, 'Watched');
    expect(screen.getByRole('button', { name: 'Watched' })).toBeInTheDocument();
  });

  it('shows Last Watched range filter when TAUTULLI is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ ...propsFor(['TAUTULLI']), options: NO_OPTIONS })} />);
    await addFilter(user, /last watched/i);
    expect(screen.getByRole('button', { name: /last watched/i })).toBeInTheDocument();
  });

  it('shows Last Watched range filter when PLEX is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ ...propsFor(['PLEX']), options: NO_OPTIONS })} />);
    await addFilter(user, /last watched/i);
    expect(screen.getByRole('button', { name: /last watched/i })).toBeInTheDocument();
  });

  it('does not show play history controls when neither TAUTULLI nor PLEX configured', () => {
    render(<MediaFilterBar {...makeProps({ ...propsFor(['RADARR']), options: NO_OPTIONS })} />);
    expect(screen.queryByRole('button', { name: /last watched/i })).not.toBeInTheDocument();
  });
});

describe('MediaFilterBar — Seerr controls', () => {
  it('shows Has Issue filter when SEERR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ ...propsFor(['SEERR']), options: NO_OPTIONS })} />);
    await addFilter(user, /has issue/i);
    expect(screen.getByRole('button', { name: /has issue/i })).toBeInTheDocument();
  });

  it('shows Request Status options (e.g. Approved) when SEERR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ ...propsFor(['SEERR']), options: NO_OPTIONS })} />);
    await addFilter(user, 'Status');
    expect(screen.getByRole('button', { name: 'Approved' })).toBeInTheDocument();
  });

  it('picking a request status sets the filter to its word', async () => {
    const user = setupUser();
    const onFilterChange = vi.fn();
    render(
      <MediaFilterBar
        {...makeProps({ ...propsFor(['SEERR']), options: NO_OPTIONS, onFilterChange })}
      />
    );
    await addFilter(user, 'Status');
    await user.click(screen.getByRole('button', { name: 'Approved' }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('requestStatus'), 'approved');
  });

  it('does not show Seerr controls when SEERR is not configured', () => {
    render(<MediaFilterBar {...makeProps({ ...propsFor(['RADARR']), options: NO_OPTIONS })} />);
    expect(screen.queryByRole('button', { name: /has issue/i })).not.toBeInTheDocument();
  });
});

describe('MediaFilterBar — TMDB controls', () => {
  it('shows Production status options (e.g. Returning Series) when TMDB is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ ...propsFor(['TMDB']), options: NO_OPTIONS })} />);
    await addFilter(user, /production status/i);
    expect(screen.getByRole('button', { name: 'Returning Series' })).toBeInTheDocument();
  });

  it('does not show Production status options when TMDB is not configured', () => {
    render(<MediaFilterBar {...makeProps({ ...propsFor(['RADARR']), options: NO_OPTIONS })} />);
    expect(screen.queryByRole('button', { name: 'Returning Series' })).not.toBeInTheDocument();
  });
});

describe('MediaFilterBar — series predicate controls', () => {
  it('renders Sonarr Rating filter in series section when SONARR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps(propsFor(['SONARR']))} />);
    await addFilter(user, /sonarr rating/i);
    expect(screen.getByRole('button', { name: /sonarr rating/i })).toBeInTheDocument();
  });

  it('renders Ended filter in series section when SONARR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps(propsFor(['SONARR']))} />);
    await addFilter(user, 'Ended');
    expect(screen.getByRole('button', { name: 'Finished' })).toBeInTheDocument();
  });

  it('renders Last Aired filter in series section when SONARR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps(propsFor(['SONARR']))} />);
    await addFilter(user, /last aired/i);
    expect(screen.getByRole('button', { name: /last aired/i })).toBeInTheDocument();
  });

  it('renders % Episodes filter in series section when SONARR is configured', async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps(propsFor(['SONARR']))} />);
    await addFilter(user, /% episodes/i);
    expect(screen.getByRole('button', { name: /% episodes/i })).toBeInTheDocument();
  });

  it('does not render series-specific filters when SONARR is not configured', () => {
    render(<MediaFilterBar {...makeProps(propsFor(['RADARR']))} />);
    expect(screen.queryByRole('button', { name: /sonarr rating/i })).not.toBeInTheDocument();
  });
});

// ─── Rendering from the descriptor alone ──────────────────────────────────────
//
// Rules here exist only as descriptors: no key in this file's fixtures or in the
// component names them, so they render correctly only if the descriptor carries
// everything the control needs.

describe('MediaFilterBar — renders a rule it has never seen', () => {
  it('labels a boolean rule with the value labels its descriptor carries', async () => {
    const user = setupUser();
    const remastered: MediaRuleDescriptor = {
      key: 'isRemastered',
      label: 'Remaster',
      group: 'Movies',
      contentTypes: ['movie'],
      suppliedFor: ['movie'],
      dataType: 'boolean',
      valueLabels: { true: 'Remastered', false: 'Original cut' },
    };
    render(<MediaFilterBar {...makeProps({ rules: [remastered] })} />);
    await addFilter(user, 'Remaster');
    expect(screen.getByRole('button', { name: 'Remastered' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Original cut' })).toBeInTheDocument();
  });

  it("offers an enum rule's descriptor options under its short label", async () => {
    const user = setupUser();
    const hdrFormat: MediaRuleDescriptor = {
      key: 'hdrFormat',
      label: 'HDR format',
      group: 'Movies',
      contentTypes: ['movie'],
      suppliedFor: ['movie'],
      dataType: 'string',
      options: [
        { value: 'dolbyVision', label: 'Dolby Vision' },
        { value: 'hdr10', label: 'HDR10' },
      ],
      shortLabel: 'HDR',
    };
    const onFilterChange = vi.fn();
    render(<MediaFilterBar {...makeProps({ rules: [hdrFormat], onFilterChange })} />);
    await addFilter(user, 'HDR format');
    expect(screen.getByText('HDR')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dolby Vision' }));
    expect(onFilterChange).toHaveBeenCalledWith(ruleKeyed('hdrFormat'), 'dolbyVision');
  });

  it("offers a multi-value rule's options from its descriptor, each id option naming its instance", async () => {
    const user = setupUser();
    const codecFamily: MediaRuleDescriptor = {
      key: 'codecFamily',
      label: 'Codec family',
      group: 'Movies',
      contentTypes: ['movie'],
      suppliedFor: ['movie'],
      dataType: 'string-list',
      options: [
        { value: 'h264', label: 'h264' },
        { value: 'hevc', label: 'hevc' },
      ],
    };
    const preferredProfile: MediaRuleDescriptor = {
      key: 'preferredProfileIds',
      label: 'Preferred profile',
      group: 'Movies',
      contentTypes: ['movie'],
      suppliedFor: ['movie'],
      dataType: 'instance-ids',
      options: [
        { value: 1, label: 'HD-1080p', providerId: 1, providerName: 'Radarr 4K' },
        { value: 2, label: 'Any', providerId: 3, providerName: 'Radarr Standard' },
      ],
    };
    render(<MediaFilterBar {...makeProps({ rules: [codecFamily, preferredProfile] })} />);
    await addFilter(user, 'Codec family');
    await user.click(screen.getByRole('button', { name: /codec family/i }));
    expect(screen.getByRole('menuitemcheckbox', { name: /hevc/i })).toBeInTheDocument();

    await addFilter(user, 'Preferred profile');
    await user.click(screen.getByRole('button', { name: /preferred profile/i }));
    const menu = screen.getByRole('menu', { name: /preferred profile/i });
    expect(within(menu).getByRole('menuitemcheckbox', { name: /HD-1080p/i })).toBeInTheDocument();
    expect(within(menu).getByText('Radarr 4K')).toBeInTheDocument();
    expect(within(menu).getByText('Radarr Standard')).toBeInTheDocument();
  });

  const ungroupedRules: MediaRuleDescriptor[] = [
    {
      key: RuleKeys.productionStatus,
      label: 'Edition',
      contentTypes: ['movie', 'series'],
      suppliedFor: ['movie', 'series'],
      dataType: 'string',
    },
    {
      key: 'runtime',
      label: 'Runtime',
      contentTypes: ['movie', 'series'],
      suppliedFor: ['movie', 'series'],
      dataType: 'range',
    },
    {
      key: 'hasFile',
      label: 'Has file',
      group: 'Movies',
      contentTypes: ['movie'],
      suppliedFor: ['movie'],
      dataType: 'boolean',
    },
  ];
  const withGroupedValue = { filters: filtersWith({ movie: { [RuleKeys.hasFile]: true } }) };
  const precedes = (a: HTMLElement, b: HTMLElement) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('renders a rule with no group first, with its data-type control', () => {
    render(<MediaFilterBar {...makeProps({ rules: ungroupedRules, ...withGroupedValue })} />);
    const bar = within(screen.getByRole('search'));
    const edition = bar.getByRole('searchbox', { name: /filter by edition/i });
    const runtime = bar.getByRole('button', { name: /runtime filter/i });
    const movies = bar.getByText('Movies');
    expect(precedes(edition, movies)).toBe(true);
    expect(precedes(runtime, movies)).toBe(true);
  });

  it("a free-text rule's chip reads its value quoted", () => {
    render(
      <MediaFilterBar
        {...makeProps({
          rules: ungroupedRules,
          isActive: true,
          filters: filtersWith({ shared: { [RuleKeys.productionStatus]: "Director's Cut" } }),
        })}
      />
    );
    const chips = within(screen.getByRole('list', { name: /active filters/i }));
    expect(
      chips.getByRole('button', { name: "Remove filter: “Director's Cut”" })
    ).toBeInTheDocument();
  });

  it('names a chosen option its rule no longer lists on its condition chip', () => {
    render(
      <MediaFilterBar
        {...makeProps({
          options: {
            series: {
              seriesType: [
                { value: 'standard', label: 'Standard' },
                { value: 'anime', label: 'Anime' },
              ],
            },
          },
          isActive: true,
          filters: filtersWith({ series: { [RuleKeys.seriesType]: 'daily' } }),
        })}
      />
    );
    const chips = within(screen.getByRole('list', { name: /active filters/i }));
    expect(chips.getByRole('button', { name: /remove filter:.*daily/i })).toBeInTheDocument();
  });

  it('marks a chosen option its rule no longer lists on its condition chip', () => {
    render(
      <MediaFilterBar
        {...makeProps({
          options: {
            series: {
              seriesType: [
                { value: 'standard', label: 'Standard' },
                { value: 'anime', label: 'Anime' },
              ],
            },
          },
          isActive: true,
          filters: filtersWith({ series: { [RuleKeys.seriesType]: 'daily' } }),
        })}
      />
    );
    const chips = within(screen.getByRole('list', { name: /active filters/i }));
    expect(chips.getByRole('button', { name: /daily \(unlisted\)/i })).toBeInTheDocument();
  });

  it('names a chosen option its rule lists by its label on its chip, unquoted', () => {
    render(
      <MediaFilterBar
        {...makeProps({
          options: {
            series: {
              seriesType: [
                { value: 'standard', label: 'Standard' },
                { value: 'anime', label: 'Anime' },
              ],
            },
          },
          isActive: true,
          filters: filtersWith({ series: { [RuleKeys.seriesType]: 'anime' } }),
        })}
      />
    );
    const chips = within(screen.getByRole('list', { name: /active filters/i }));
    expect(chips.getByRole('button', { name: 'Remove filter: Anime' })).toBeInTheDocument();
  });

  it('a range filter on mobile shows From and To inputs, each editing one bound', async () => {
    const user = setupUser();
    const onFilterType = vi.fn();
    render(<MediaFilterBar {...makeProps({ mobileOpen: true, onFilterType })} />);
    const dialog = within(screen.getByRole('dialog'));
    await addFilter(user, 'Added', dialog);
    const section = within(dialog.getByRole('heading', { name: 'Library' }).parentElement!);
    fireEvent.change(section.getByRole('spinbutton', { name: 'From' }), { target: { value: '5' } });
    const [rule, change] = onFilterType.mock.calls.at(-1)!;
    expect(rule).toEqual(ruleKeyed('addedDaysAgo'));
    expect(change({ max: 30 })).toEqual({ min: 5, max: 30 });
  });

  const heldRangeRules: MediaRuleDescriptor[] = [
    { ...ungroupedRules[1], heldRange: { min: 1999, max: 2021 } } as MediaRuleDescriptor,
    {
      key: 'bitrate',
      label: 'Bitrate',
      contentTypes: ['movie', 'series'],
      suppliedFor: ['movie', 'series'],
      dataType: 'range',
      heldRange: null,
    },
  ];

  it("a range control's placeholders are its held range, or Min and Max when it has none", async () => {
    const user = setupUser();
    render(<MediaFilterBar {...makeProps({ rules: heldRangeRules })} />);
    await user.click(screen.getByRole('button', { name: /runtime filter/i }));
    expect(screen.getByRole('spinbutton', { name: /from/i })).toHaveAttribute(
      'placeholder',
      '1999'
    );
    expect(screen.getByRole('spinbutton', { name: /to/i })).toHaveAttribute('placeholder', '2021');
    await user.click(screen.getByRole('button', { name: /bitrate filter/i }));
    expect(screen.getByRole('spinbutton', { name: /from/i })).toHaveAttribute('placeholder', 'Min');
    expect(screen.getByRole('spinbutton', { name: /to/i })).toHaveAttribute('placeholder', 'Max');
  });

  it("a range's mobile placeholders are its held range, or Min and Max when it has none", () => {
    render(<MediaFilterBar {...makeProps({ rules: heldRangeRules, mobileOpen: true })} />);
    const dialog = within(screen.getByRole('dialog'));
    const runtime = within(dialog.getByRole('group', { name: 'Runtime' }));
    expect(runtime.getByRole('spinbutton', { name: 'From' })).toHaveAttribute(
      'placeholder',
      '1999'
    );
    expect(runtime.getByRole('spinbutton', { name: 'To' })).toHaveAttribute('placeholder', '2021');
    const bitrate = within(dialog.getByRole('group', { name: 'Bitrate' }));
    expect(bitrate.getByRole('spinbutton', { name: 'From' })).toHaveAttribute('placeholder', 'Min');
    expect(bitrate.getByRole('spinbutton', { name: 'To' })).toHaveAttribute('placeholder', 'Max');
  });

  it('renders a rule with no group at the top of the mobile sheet, under its own label', () => {
    render(
      <MediaFilterBar
        {...makeProps({ rules: ungroupedRules, mobileOpen: true, ...withGroupedValue })}
      />
    );
    const dialog = within(screen.getByRole('dialog'));
    const edition = dialog.getByRole('searchbox', { name: /filter by edition/i });
    const runtime = dialog.getByRole('heading', { name: 'Runtime' });
    const movies = dialog.getByRole('heading', { name: 'Movies' });
    expect(dialog.getByRole('spinbutton', { name: 'From' })).toBeInTheDocument();
    expect(precedes(edition, movies)).toBe(true);
    expect(precedes(runtime, movies)).toBe(true);
  });

  it('a typed change never returns a picked rule to the filter picker', async () => {
    const user = setupUser();
    const edition: MediaRuleDescriptor = {
      key: RuleKeys.productionStatus,
      label: 'Edition',
      group: 'Movies',
      contentTypes: ['movie'],
      suppliedFor: ['movie'],
      dataType: 'string',
    };
    const onFilterType = vi.fn();
    const { rerender } = render(
      <MediaFilterBar {...makeProps({ rules: [edition], onFilterType })} />
    );
    await addFilter(user, 'Edition');
    const typed = filtersWith({ movie: { [RuleKeys.productionStatus]: 'Final' } });
    rerender(
      <MediaFilterBar {...makeProps({ rules: [edition], onFilterType, askedFilters: typed })} />
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'Edition' }), { target: { value: '' } });
    expect(onFilterType).toHaveBeenCalledWith(ruleKeyed(RuleKeys.productionStatus), undefined);
    expect(screen.getByRole('textbox', { name: 'Edition' })).toBeInTheDocument();
  });

  it('renders a string rule with no options as a free-text input', async () => {
    const user = setupUser();
    const edition: MediaRuleDescriptor = {
      key: RuleKeys.productionStatus,
      label: 'Edition',
      group: 'Movies',
      contentTypes: ['movie'],
      suppliedFor: ['movie'],
      dataType: 'string',
    };
    const onFilterType = vi.fn();
    render(<MediaFilterBar {...makeProps({ rules: [edition], onFilterType })} />);
    await addFilter(user, 'Edition');
    fireEvent.change(screen.getByRole('textbox', { name: 'Edition' }), {
      target: { value: "Director's Cut" },
    });
    expect(onFilterType).toHaveBeenCalledWith(
      ruleKeyed(RuleKeys.productionStatus),
      "Director's Cut"
    );
  });

  it('shows a rule under the section heading its descriptor names, on desktop and mobile', async () => {
    const user = setupUser();
    const atmos: MediaRuleDescriptor = {
      key: 'dolbyAtmos',
      label: 'Dolby Atmos',
      contentTypes: ['movie', 'series'],
      suppliedFor: ['movie', 'series'],
      dataType: 'boolean',
      valueLabels: { true: 'Atmos', false: 'No Atmos' },
      group: 'Audio',
    };
    render(<MediaFilterBar {...makeProps({ rules: [atmos], mobileOpen: true })} />);
    await addFilter(user, 'Dolby Atmos', within(screen.getByRole('dialog')));
    expect(
      within(screen.getByRole('dialog')).getByRole('heading', { name: 'Audio' })
    ).toBeVisible();
    expect(within(screen.getByRole('search')).getByText('Audio')).toBeInTheDocument();
  });
});
