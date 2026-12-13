import { contract } from '@contract/index';
import { DataTypes, type Filter, RuleKeys } from '@contract/schemas';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@tests/helpers/component';
import { mockProcedure } from '@tests/mocks/contract';
import { MOCK_RULES } from '@tests/mocks/handlers/media';
import { setRouterAddress } from '@tests/mocks/next/router';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it } from 'vitest';
import MediaPage from '../index.page';

beforeEach(() => setRouterAddress({ watched: 'true' }, '/media'));

const NO_PROVIDER = {
  id: 'no-provider::watched',
  kind: 'no-provider' as const,
  ruleKey: 'watched',
  providerIds: [],
  message: 'Watched filter needs a Plex, Jellyfin or Tautulli provider, and none is active',
  clears: 'Activate a Plex, Jellyfin or Tautulli provider.',
};

const Wrapper = ({ children }: { children: React.ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
);

describe('MediaPage — a filter no active service supplies', () => {
  it('applies the filter the URL names and warns which service it needs', async () => {
    const browsed: Filter[][] = [];
    server.use(
      mockProcedure(contract.media.rules, () =>
        MOCK_RULES.map((rule) => (rule.key === 'watched' ? { ...rule, suppliedFor: [] } : rule))
      ),
      mockProcedure(contract.media.browse.movie, ({ request }) => {
        const filters = JSON.parse(
          new URL(request.url).searchParams.get('filters') ?? '[]'
        ) as Filter[];
        browsed.push(filters);
        const applied = filters.some((f) => f.ruleKey === 'watched');
        return {
          items: [],
          totalCount: 0,
          libraryVersion: 1,
          page: 1,
          pageSize: 48,
          records: [],
          findings: applied ? [NO_PROVIDER] : [],
          mediaPage: applied ? ('warns' as const) : ('clear' as const),
        };
      })
    );
    render(<MediaPage />, { wrapper: Wrapper });

    const notice = await screen.findByRole(
      'status',
      { name: 'Filter warnings' },
      { timeout: 3000 }
    );
    expect(notice).toHaveTextContent('needs a Plex, Jellyfin or Tautulli provider');
    await waitFor(() =>
      expect(browsed.at(-1)).toContainEqual({
        ruleKey: RuleKeys.watched,
        dataType: DataTypes.boolean,
        value: true,
      })
    );
  });
});
