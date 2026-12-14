import { contract } from '@contract/index';
import type { MediaRuleDescriptor } from '@contract/media';
import { DataTypes, RuleKeys } from '@contract/schemas';
import { act, renderHook, waitFor } from '@testing-library/react';
import { mockProcedure } from '@tests/mocks/contract';
import { routerWrites, setRouterAddress } from '@tests/mocks/next/router';
import { server } from '@tests/mocks/server';
import React from 'react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it } from 'vitest';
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
  options: [],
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

async function renderReady() {
  const view = renderHook(() => useMediaView(), { wrapper });
  await waitFor(() => expect(view.result.current.ready).toBe(true));
  return view;
}

describe('useMediaView — reading the URL', () => {
  it('holds no filters when the URL names none', async () => {
    const { result } = await renderReady();
    expect(result.current.filtersOf('movie')).toEqual([]);
    expect(result.current.filtersOf('series')).toEqual([]);
  });

  it('shows the filters the URL names once the rules have loaded', async () => {
    setRouterAddress({
      title: 'batman',
      movieTagIds: '1,2',
      movieTagIdsProviderId: '1',
      seriesTagIds: '3',
      seriesTagIdsProviderId: '1',
    });
    const { result } = await renderReady();
    expect(result.current.filtersOf('movie')).toEqual([
      { ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'batman' },
      {
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [
          { providerId: 1, id: 1 },
          { providerId: 1, id: 2 },
        ],
      },
    ]);
    expect(result.current.filtersOf('series')).toEqual([
      { ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'batman' },
      {
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [{ providerId: 1, id: 3 }],
      },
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
    act(() => result.current.changeFilter(HAS_FILE, true));
    expect(result.current.filtersOf('movie')).toEqual([
      { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
    ]);
    expect(result.current.filtersOf('series')).toEqual([
      { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
    ]);
  });

  it('changes a one-content-type filter without touching the other', async () => {
    const { result } = await renderReady();
    act(() =>
      result.current.changeFilter(MOVIE_TAGS, [
        { providerId: 5, id: 1 },
        { providerId: 5, id: 2 },
      ])
    );
    expect(result.current.filtersOf('movie')).toEqual([
      {
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [
          { providerId: 5, id: 1 },
          { providerId: 5, id: 2 },
        ],
      },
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

describe('useMediaView — sort and Clear', () => {
  it('keeps a series filter still being typed when Clear removes the movie filters of the same key', async () => {
    const { result } = await renderReady();
    act(() => result.current.typeFilter(SERIES_TAGS, [{ providerId: 6, id: 3 }]));
    act(() => result.current.clearFilters('movie'));

    await waitFor(() =>
      expect(result.current.filtersOf('series')).toContainEqual({
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [{ providerId: 6, id: 3 }],
      })
    );
  });

  it('keeps each content type’s sort out of its filters', async () => {
    const { result } = await renderReady();
    await act(async () => result.current.changeSort('movie', 'year_desc'));
    await act(async () => result.current.changeSort('series', 'status_asc'));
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
