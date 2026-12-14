import { contract } from '@contract/index';
import { DataTypes, type MediaQueryRecord, RuleKeys } from '@contract/schemas';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { SWRConfig } from 'swr';
import { describe, expect, it } from 'vitest';
import { mockProcedure } from '../../../tests/mocks/contract';
import { server } from '../../../tests/mocks/server';
import { useMediaQueries } from '../useMediaQueries';

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(SWRConfig, { value: { provider: () => new Map() } }, children);

const savedQuery: MediaQueryRecord = {
  id: 1,
  name: 'My query',
  contentType: 'movie',
  filters: [],
  health: {
    findings: [],
    queryList: 'clear',
  },
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('useMediaQueries — save', () => {
  it('posts registry-keyed filters for the given contentType, no translation', async () => {
    let body: unknown;
    server.use(
      mockProcedure(contract.mediaQueries.create, async ({ request }) => {
        body = await request.json();
        return savedQuery;
      }),
      mockProcedure(contract.mediaQueries.list, () => [])
    );

    const { result } = renderHook(() => useMediaQueries(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await result.current.save('My query', 'movie', [
      {
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [
          { providerId: 1, id: 1 },
          { providerId: 1, id: 2 },
        ],
      },
      { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
    ]);

    expect(body).toEqual({
      name: 'My query',
      contentType: 'movie',
      filters: [
        {
          ruleKey: RuleKeys.tagIds,
          dataType: DataTypes['instance-ids'],
          value: [
            { providerId: 1, id: 1 },
            { providerId: 1, id: 2 },
          ],
        },
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
      ],
    });
  });

  it('posts an instance-scoped value through untouched', async () => {
    let body: unknown;
    server.use(
      mockProcedure(contract.mediaQueries.create, async ({ request }) => {
        body = await request.json();
        return savedQuery;
      }),
      mockProcedure(contract.mediaQueries.list, () => [])
    );

    const { result } = renderHook(() => useMediaQueries(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await result.current.save('4k query', 'movie', [
      {
        ruleKey: RuleKeys.qualityProfileIds,
        dataType: DataTypes['instance-ids'],
        value: [{ providerId: 3, id: 5 }],
      },
    ]);

    expect(body).toEqual({
      name: '4k query',
      contentType: 'movie',
      filters: [
        {
          ruleKey: RuleKeys.qualityProfileIds,
          dataType: DataTypes['instance-ids'],
          value: [{ providerId: 3, id: 5 }],
        },
      ],
    });
  });
});
