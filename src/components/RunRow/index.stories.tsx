import type { AutomationRunDto } from '@app/hooks/useAutomationRuns';
import type { Story } from '@ladle/react';
import { automationRun, freshness } from '@tests/factories/anyProgram';
import RunRow from './index';

const succeeded = (): AutomationRunDto =>
  automationRun({
    id: 1,
    automationId: 1,
    automationName: 'Nightly Cleanup',
    task: { label: 'Unmonitor movie', provider: 'Radarr' },
    ranAt: '2026-06-04T02:00:00.000Z',
    status: 'success',
    itemCount: 5,
    freshness: freshness({
      asOf: 1_780_531_200,
      stale: [{ provider: 'Tautulli', kind: 'facts', failed: true }],
    }),
    createdAt: '2026-06-04T02:00:00.000Z',
  });

const failed = (): AutomationRunDto => ({
  ...succeeded(),
  id: 2,
  ranAt: '2026-06-03T02:00:00.000Z',
  status: 'error',
  itemCount: 0,
  error: 'Connection refused',
});

const skipped = (): AutomationRunDto => ({
  ...succeeded(),
  id: 3,
  ranAt: '2026-06-05T02:00:00.000Z',
  status: 'skipped',
  itemCount: 0,
  error: 'Tags filter names Radarr instance 3, which is not an active provider',
});

/** A run whose automation has since been deleted: it still names what ran and where. */
const ofDeletedAutomation = (): AutomationRunDto => ({
  ...succeeded(),
  id: 4,
  automationId: null,
  automationName: 'Old cleanup',
  task: { label: 'Delete movie + files', provider: 'Radarr' },
});

/** A system job's run: Warden's own work, with no provider task. */
const systemRun = (): AutomationRunDto => ({
  ...succeeded(),
  id: 5,
  automationName: 'Catalog refresh',
  task: null,
  itemCount: null,
  freshness: null,
});

function RunsTable({ children }: { children: React.ReactNode }) {
  return (
    <div className="p-6 max-w-4xl">
      <table className="w-full border border-border rounded-lg bg-surface-panel">
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export const WithTargetedItems: Story = () => (
  <RunsTable>
    <RunRow run={succeeded()} />
  </RunsTable>
);
WithTargetedItems.storyName = 'Run that targeted items (expandable)';

export const WithoutTargetedItems: Story = () => (
  <RunsTable>
    <RunRow run={failed()} />
  </RunsTable>
);
WithoutTargetedItems.storyName = 'Run that targeted nothing';

export const ExpandedWithRemovedItem: Story = () => (
  <RunsTable>
    <RunRow run={succeeded()} defaultExpanded />
  </RunsTable>
);
ExpandedWithRemovedItem.storyName = 'Expanded (one title since removed)';

export const Skipped: Story = () => (
  <RunsTable>
    <RunRow run={skipped()} />
  </RunsTable>
);
Skipped.storyName = 'Skipped (automation was invalid)';

export const OfDeletedAutomation: Story = () => (
  <RunsTable>
    <RunRow run={ofDeletedAutomation()} />
  </RunsTable>
);
OfDeletedAutomation.storyName = 'Run of a deleted automation';

export const SystemRun: Story = () => (
  <RunsTable>
    <RunRow run={systemRun()} />
  </RunsTable>
);
SystemRun.storyName = 'System job run (no provider task)';
