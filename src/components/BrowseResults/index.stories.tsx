import MediaCard from '@app/components/MediaCard';
import type { MediaSourceDescriptor } from '@app/hooks/useMediaSources';
import type { RefreshRecord } from '@contract/media';
import {
  describeFinding,
  type FindingDescription,
  type ReadinessFinding,
} from '@contract/readiness';
import type { Story } from '@ladle/react';
import {
  mediaSourceDescriptor,
  readinessFinding,
  refreshRecord,
} from '@tests/factories/anyProgram';
import { BrowseResults, type MediaSlice } from './index';

interface Title {
  id: number;
  title: string;
  year: number;
  hasFile: boolean;
}

const TITLES: Title[] = [
  { id: 1, title: 'Heat', year: 1995, hasFile: true },
  { id: 2, title: 'Arrival', year: 2016, hasFile: true },
  { id: 3, title: 'Dune', year: 2021, hasFile: false },
];

const radarr = (): MediaSourceDescriptor =>
  mediaSourceDescriptor({
    contentType: 'movie',
    ownerType: 'RADARR',
    instances: [{ id: 1, name: 'Radarr' }],
  });

const records = (): RefreshRecord[] => [
  refreshRecord({
    providerId: 1,
    provider: 'Radarr',
    refreshedAt: Math.floor(new Date('2026-11-15T14:03:00Z').getTime() / 1000),
  }),
];

const finding = (description: FindingDescription): ReadinessFinding =>
  readinessFinding({
    id: JSON.stringify(description),
    kind: description.kind,
    providerIds: [],
    ...describeFinding(description),
  });

function slice(overrides: Partial<MediaSlice<Title>> = {}): MediaSlice<Title> {
  return {
    total: 0,
    at: () => ({ loading: true }),
    isLoading: false,
    requestKey: 'movie|[]|',
    report: () => {},
    retry: () => {},
    ...overrides,
  };
}

/** A slice holding `titles`, all loaded. */
function loaded(titles: Title[]): Partial<MediaSlice<Title>> {
  return { total: titles.length, at: (position) => ({ item: titles[position] }) };
}

function Results({
  results,
  source = radarr(),
  filtered = false,
  updating = false,
}: {
  results: MediaSlice<Title>;
  source?: MediaSourceDescriptor;
  filtered?: boolean;
  updating?: boolean;
}) {
  return (
    <div className="p-3 sm:p-6">
      <BrowseResults
        contentType="movie"
        results={results}
        shown
        density="normal"
        source={source}
        sourceLabel="Radarr"
        filtered={filtered}
        updating={updating}
        onClearFilters={() => {}}
        renderItem={(title: Title) => (
          <MediaCard key={title.id} id={`movie-${title.id}`}>
            <MediaCard.Poster alt={title.title} />
            <MediaCard.Content>
              <MediaCard.Title>{title.title}</MediaCard.Title>
              <MediaCard.Year>{title.year}</MediaCard.Year>
              <MediaCard.StatusBadge status={title.hasFile ? 'downloaded' : 'missing'} />
            </MediaCard.Content>
          </MediaCard>
        )}
      />
    </div>
  );
}

export const Titles: Story = () => (
  <Results results={slice({ ...loaded(TITLES), records: records() })} />
);

/** A change to the filters is still on its way: the titles shown are for the previous search. */
export const Updating: Story = () => (
  <Results results={slice({ ...loaded(TITLES), records: records() })} updating />
);

/** Nothing matched the previous search, and a new one is on its way: no "no match" message yet. */
export const UpdatingAfterNoMatch: Story = () => <Results results={slice()} filtered updating />;

export const Loading: Story = () => <Results results={slice({ isLoading: true, total: null })} />;

export const WithWarnings: Story = () => (
  <Results
    results={slice({
      ...loaded(TITLES),
      records: records(),
      findings: [
        finding({
          kind: 'no-provider',
          ruleLabel: 'Watched',
          supplierLabels: ['Tautulli', 'Plex', 'Jellyfin'],
          offered: true,
        }),
      ],
    })}
  />
);

export const NoMatch: Story = () => <Results results={slice()} filtered />;

export const EmptyLibrary: Story = () => <Results results={slice()} />;

export const NoSource: Story = () => (
  <Results results={slice()} source={{ ...radarr(), configured: false, instances: [] }} />
);

export const LoadFailed: Story = () => (
  <Results results={slice({ total: null, error: new Error('Network error') })} />
);

export default { title: 'BrowseResults' };
