import type { AutomationDto } from '@app/hooks/useAutomations';
import { contract } from '@contract/index';
import userEvent from '@testing-library/user-event';
import {
  automation,
  managedMoviePage,
  managedSeriesPage,
  refreshRecord,
} from '@tests/factories/anyProgram';
import { render, screen, waitFor } from '@tests/helpers/component';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { describe, expect, it } from 'vitest';
import SystemPage from '../index.page';

const Wrapper = ({ children }: { children: React.ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
);

const SYSTEM_AUTOMATIONS: AutomationDto[] = [
  automation({
    id: 101,
    name: 'Identity Resolution',
    kind: 'system',
    query: null,
    provider: null,
    taskId: 'system:identity-resolution',
    schedule: '0 */6 * * *',
  }),
  automation({
    id: 102,
    name: 'Enrichment',
    kind: 'system',
    query: null,
    provider: null,
    taskId: 'system:enrichment',
    schedule: '0 3 * * *',
  }),
];

function useSystemList() {
  server.use(
    mockProcedure(contract.automations.list, ({ request }) => {
      const kind = new URL(request.url).searchParams.get('kind');
      return kind === 'system' ? SYSTEM_AUTOMATIONS : [];
    })
  );
}

describe('SystemPage', () => {
  it('says how current the library copy is beside the title count, naming a failed provider', async () => {
    useSystemList();
    const radarr = refreshRecord({
      providerId: 1,
      provider: 'Radarr',
      refreshedAt: 1_794_800_000,
    });
    const tautulli = refreshRecord({
      providerId: 3,
      provider: 'Tautulli',
      kind: 'facts',
      refreshedAt: null,
      failedAt: 1_794_800_000,
      error: 'down',
    });
    server.use(
      mockProcedure(contract.media.browse.movie, () =>
        managedMoviePage({ totalCount: 3, page: 1, pageSize: 1, records: [radarr, tautulli] })
      ),
      mockProcedure(contract.media.browse.series, () =>
        managedSeriesPage({ totalCount: 3, page: 1, pageSize: 1, records: [tautulli] })
      )
    );

    render(<SystemPage />, { wrapper: Wrapper });

    const line = await screen.findByRole('status', { name: 'How current this is' });
    expect(line.textContent).toMatch(/^As of .* · Tautulli's data failed to refresh$/);
  });

  it('lists the seeded system automations each with a Run-now control', async () => {
    useSystemList();

    render(<SystemPage />, { wrapper: Wrapper });

    await waitFor(() => expect(screen.getByText('Identity Resolution')).toBeInTheDocument());
    expect(screen.getByText('Enrichment')).toBeInTheDocument();
    expect(screen.getAllByTitle('Run now')).toHaveLength(2);
  });

  it('POSTs /:id/run when a Run-now control is clicked', async () => {
    useSystemList();
    let runUrl = '';
    server.use(
      mockProcedure(contract.automations.run, ({ request }) => {
        runUrl = request.url;
        return null;
      })
    );

    render(<SystemPage />, { wrapper: Wrapper });
    await waitFor(() => expect(screen.getByText('Identity Resolution')).toBeInTheDocument());

    await userEvent.click(screen.getAllByTitle('Run now')[0]);

    await waitFor(() => expect(runUrl).toMatch(/\/api\/automations\/101\/run$/));
  });
});
