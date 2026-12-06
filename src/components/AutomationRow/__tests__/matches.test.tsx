import type { AutomationDto } from '@app/hooks/useAutomations';
import type { AutomationReadiness } from '@contract/automations';
import { contract } from '@contract/index';
import { render, screen } from '@testing-library/react';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { describe, expect, it } from 'vitest';
import AutomationRow from '../index';

const readiness = (over: Partial<AutomationReadiness>): AutomationReadiness => ({
  needsFix: [],
  problems: [],
  count: 3,
  contentType: 'movie',
  records: [],
  ...over,
});

/** A Radarr automation, named for its id so each test's row reads its own check. */
const automation = (id: number): AutomationDto => ({
  id,
  name: `Unmonitor stale ${id}`,
  kind: 'user',
  query: { id: 1, name: 'Stale Movies', contentType: 'movie' },
  queries: [{ queryId: 1, role: 'include', sortOrder: 0 }],
  provider: { id: 1, name: 'Radarr', type: 'RADARR' },
  taskId: 'unmonitorMovie',
  schedule: '0 2 * * *',
  status: 'active',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
});

const row = (id: number) =>
  render(
    <table>
      <tbody>
        <AutomationRow automation={automation(id)} />
      </tbody>
    </table>
  );

describe('What an automation would act on now, on its row', () => {
  it('says how many titles it would act on now', async () => {
    server.use(mockProcedure(contract.automations.readiness, () => readiness({ count: 3 })));
    row(701);

    expect(await screen.findByText('Would act on 3 titles')).toBeInTheDocument();
  });
});
