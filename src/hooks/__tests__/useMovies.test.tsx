import { contract } from '@contract/index';
import { DataTypes, type Filter, RuleKeys } from '@contract/schemas';
import { renderHook, waitFor } from '@testing-library/react';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { describe, expect, it } from 'vitest';
import { useMovies } from '../useMovies';

const EMPTY_PAGE = {
  items: [],
  totalCount: 0,
  libraryVersion: 1,
  page: 1,
  pageSize: 48,
  records: [],
  findings: [],
  mediaPage: 'clear' as const,
};

describe('useMovies', () => {
  it('loads the first page: the count and the titles it holds', async () => {
    const { result } = renderHook(() => useMovies());

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect([result.current.total, result.current.at(0), result.current.at(48)]).toEqual([
      96,
      { item: expect.objectContaining({ title: 'Movie 1' }) },
      { loading: true },
    ]);
  });

  it("takes the copy's refresh records and findings from the newest answer", async () => {
    const records = [
      {
        providerId: 1,
        provider: 'Radarr Main',
        kind: 'catalog' as const,
        refreshedAt: 1_794_000_000,
        failedAt: null,
        error: null,
      },
    ];
    server.use(
      mockProcedure(contract.media.browse.movie, () => ({
        ...EMPTY_PAGE,
        records,
      }))
    );
    const { result } = renderHook(() => useMovies());

    await waitFor(() => expect(result.current.records).toEqual(records));

    expect(result.current.findings).toEqual([]);
  });

  it('sends the filter entries as the JSON filters param, with the sort', async () => {
    const capturedUrl = { value: '' };
    server.use(
      mockProcedure(contract.media.browse.movie, ({ request }) => {
        capturedUrl.value = request.url;
        return EMPTY_PAGE;
      })
    );
    const filters: Filter[] = [
      { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
      { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 2010 } },
    ];

    const { result } = renderHook(() => useMovies({ filters, sort: 'year_desc' }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const url = new URL(capturedUrl.value);
    expect([
      JSON.parse(url.searchParams.get('filters') ?? ''),
      url.searchParams.get('sort'),
    ]).toEqual([filters, 'year_desc']);
  });

  it('no request browses nothing, and is loading', () => {
    const { result } = renderHook(() => useMovies(null));

    expect([result.current.isLoading, result.current.total]).toEqual([true, null]);
  });
});
