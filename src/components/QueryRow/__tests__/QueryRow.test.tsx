import type { MediaQueryRecord } from '@app/hooks/useMediaQueries';
import { contract } from '@contract/index';
import { DataTypes, RuleKeys } from '@contract/schemas';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockProcedure, mockProcedureFailure } from '@tests/mocks/contract';
import { MOCK_RULES } from '@tests/mocks/handlers/media';
import { server } from '@tests/mocks/server';
import { SWRConfig } from 'swr';
import { describe, expect, it, vi } from 'vitest';
import QueryRow from '../index';

const mockQuery: MediaQueryRecord = {
  id: 1,
  name: 'Stale Movies',
  contentType: 'movie',
  filters: [{ ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { max: 2020 } }],
  health: {
    findings: [],
    queryList: 'clear',
  },
  createdAt: '2024-01-15T00:00:00Z',
};

describe('QueryRow', () => {
  it('renders the query name', () => {
    render(<QueryRow query={mockQuery} onLoad={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText('Stale Movies')).toBeInTheDocument();
  });

  it('calls onLoad when Load button is clicked', async () => {
    const user = userEvent.setup();
    const onLoad = vi.fn();
    render(<QueryRow query={mockQuery} onLoad={onLoad} onDelete={vi.fn()} />);
    const load = screen.getByRole('button', { name: /load/i });
    await waitFor(() => expect(load).toBeEnabled());
    await user.click(load);
    expect(onLoad).toHaveBeenCalledTimes(1);
  });

  it('will not open in Media when a filter would be lost, and says why', async () => {
    const query = {
      ...mockQuery,
      filters: [
        { ruleKey: RuleKeys.certification, dataType: DataTypes['csv-strings'], value: 'PG' },
      ],
    };
    render(<QueryRow query={query} onLoad={vi.fn()} onDelete={vi.fn()} />);
    expect(await screen.findByText(/no longer available/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /load/i })).toBeDisabled();
  });

  it('offers no way to open in Media until the served rules have loaded', async () => {
    let serveRules = () => {};
    const rulesServed = new Promise<void>((resolve) => {
      serveRules = resolve;
    });
    server.use(
      mockProcedure(contract.media.rules, async () => {
        await rulesServed;
        return MOCK_RULES;
      })
    );
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <QueryRow query={mockQuery} onLoad={vi.fn()} onDelete={vi.fn()} />
      </SWRConfig>
    );
    const load = screen.getByRole('button', { name: /load/i });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(load).toBeDisabled();

    serveRules();
    await waitFor(() => expect(load).toBeEnabled());
  });

  it('says it could not load filter names when the rules answer failed', async () => {
    server.use(mockProcedureFailure(contract.media.rules, 500));
    render(
      <SWRConfig value={{ provider: () => new Map(), errorRetryCount: 0 }}>
        <QueryRow query={mockQuery} onLoad={vi.fn()} onDelete={vi.fn()} />
      </SWRConfig>
    );
    expect(await screen.findByText(/couldn.t load filter names/i)).toBeInTheDocument();
  });

  it('shows confirm UI before calling onDelete', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(<QueryRow query={mockQuery} onLoad={vi.fn()} onDelete={onDelete} />);
    // First click shows confirmation
    await user.click(screen.getByRole('button', { name: /delete query/i }));
    // Confirm delete
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
