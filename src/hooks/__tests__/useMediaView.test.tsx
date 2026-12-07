import { contract } from '@contract/index';
import type { MediaRuleDescriptor } from '@contract/media';
import { act, renderHook, waitFor } from '@testing-library/react';
import { mockProcedure } from '@tests/mocks/contract';
import { routerWrites, setRouterAddress } from '@tests/mocks/next/router';
import { server } from '@tests/mocks/server';
import React from 'react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMediaView } from '../useMediaView';

const TITLE: MediaRuleDescriptor = {
  key: 'title',
  label: 'Title',
  contentTypes: ['movie', 'series'],
  suppliedFor: ['movie', 'series'],
  dataType: 'string',
};
const HAS_FILE: MediaRuleDescriptor = {
  key: 'hasFile',
  label: 'Has file',
  contentTypes: ['movie', 'series'],
  suppliedFor: ['movie', 'series'],
  dataType: 'boolean',
};
const MOVIE_TAGS: MediaRuleDescriptor = {
  key: 'tagIds',
  label: 'Tags',
  contentTypes: ['movie'],
  suppliedFor: ['movie'],
  dataType: 'instance-ids',
  lookup: 'tags',
  instanceScoped: true,
};
const SERIES_TAGS: MediaRuleDescriptor = {
  ...MOVIE_TAGS,
  contentTypes: ['series'],
  suppliedFor: ['series'],
};
const IMDB: MediaRuleDescriptor = {
  key: 'imdbRating',
  label: 'IMDB rating',
  contentTypes: ['movie'],
  suppliedFor: ['movie'],
  dataType: 'range',
};
const RULES = [TITLE, HAS_FILE, MOVIE_TAGS, SERIES_TAGS, IMDB];

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(SWRConfig, { value: { provider: () => new Map() } }, children);

beforeEach(() => {
  setRouterAddress({}, '/media');
  server.use(mockProcedure(contract.media.rules, () => RULES));
});

afterEach(() => {
  vi.useRealTimers();
});

async function renderReady() {
  const view = renderHook(() => useMediaView(), { wrapper });
  await waitFor(() => expect(view.result.current.isLoading).toBe(false));
  return view;
}

describe('useMediaView — reading the URL', () => {
  it('holds no filters when the URL names none', async () => {
    const { result } = await renderReady();
    expect(result.current.filtersOf('movie')).toEqual([]);
    expect(result.current.filtersOf('series')).toEqual([]);
  });

  it('shows the filters the URL names once the rules have loaded', async () => {
    setRouterAddress({ title: 'batman', movieTagIds: '1,2', seriesTagIds: '3' });
    const { result } = await renderReady();
    expect(result.current.filtersOf('movie')).toEqual([
      { ruleKey: 'title', value: 'batman' },
      { ruleKey: 'tagIds', value: { ids: [1, 2] } },
    ]);
    expect(result.current.filtersOf('series')).toEqual([
      { ruleKey: 'title', value: 'batman' },
      { ruleKey: 'tagIds', value: { ids: [3] } },
    ]);
  });

  it('writes nothing to the URL on mount', async () => {
    await renderReady();
    expect(routerWrites()).toHaveLength(0);
  });
});

describe('useMediaView — changing filters', () => {
  it('changes a filter on every content type its rule covers', async () => {
    const { result } = await renderReady();
    act(() => result.current.changeFilter(HAS_FILE, 'true'));
    expect(result.current.filtersOf('movie')).toEqual([{ ruleKey: 'hasFile', value: 'true' }]);
    expect(result.current.filtersOf('series')).toEqual([{ ruleKey: 'hasFile', value: 'true' }]);
  });

  it('changes a one-content-type filter without touching the other', async () => {
    const { result } = await renderReady();
    act(() => result.current.changeFilter(MOVIE_TAGS, { providerId: 5, ids: [1, 2] }));
    expect(result.current.filtersOf('movie')).toEqual([
      { ruleKey: 'tagIds', value: { providerId: 5, ids: [1, 2] } },
    ]);
    expect(result.current.filtersOf('series')).toEqual([]);
  });

  it('removes a filter changed to no value, its instance with it', async () => {
    setRouterAddress({ movieTagIds: '1', movieTagIdsProviderId: '5' });
    const { result } = await renderReady();
    act(() => result.current.changeFilter(MOVIE_TAGS, undefined));
    expect(result.current.filtersOf('movie')).toEqual([]);
    expect(routerWrites().at(-1)).toMatchObject({ query: {} });
  });

  it('keeps the tab in the URL when a filter changes', async () => {
    setRouterAddress({ tab: 'series' });
    const { result } = await renderReady();
    act(() => result.current.changeFilter(TITLE, 'batman'));
    expect(routerWrites().at(-1)).toMatchObject({ query: { title: 'batman', tab: 'series' } });
  });
});

describe('useMediaView — the browsed title', () => {
  it('browses a typed title only once typing has paused', async () => {
    const { result } = await renderReady();
    vi.useFakeTimers();
    act(() => result.current.changeFilter(TITLE, 'batman'));
    expect(result.current.delayedFiltersOf('movie')).toEqual([]);
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.delayedFiltersOf('movie')).toEqual([
      { ruleKey: 'title', value: 'batman' },
    ]);
  });

  it('browses every other filter at once', async () => {
    const { result } = await renderReady();
    act(() => result.current.changeFilter(HAS_FILE, 'true'));
    expect(result.current.delayedFiltersOf('movie')).toEqual([
      { ruleKey: 'hasFile', value: 'true' },
    ]);
  });
});

describe('useMediaView — sort and Clear', () => {
  it('keeps each content type’s sort out of its filters', async () => {
    const { result } = await renderReady();
    act(() => result.current.changeSort('movie', 'year_desc'));
    act(() => result.current.changeSort('series', 'status_asc'));
    expect(result.current.sortOf('movie')).toBe('year_desc');
    expect(result.current.sortOf('series')).toBe('status_asc');
    expect(result.current.filtersOf('movie')).toEqual([]);
  });

  it('keeps the sort through Clear', async () => {
    setRouterAddress({ movieSort: 'year_desc', hasFile: 'true' });
    const { result } = await renderReady();
    act(() => result.current.clearFilters('movie'));
    expect(result.current.sortOf('movie')).toBe('year_desc');
    expect(result.current.filtersOf('movie')).toEqual([]);
  });
});
