import type { AutomationReadiness } from '@contract/automations';
import {
  type FindingDescription,
  type ReadinessFinding,
  describeFinding,
} from '@contract/readiness';
import type { Story } from '@ladle/react';
import ReadinessBlocks from './ReadinessBlocks';
import RunCheck from './RunCheck';

const finding = (description: FindingDescription): ReadinessFinding => ({
  id: JSON.stringify(description),
  kind: description.kind,
  providerIds: [],
  ...describeFinding(description),
});

const noData = finding({
  kind: 'no-data',
  ruleLabel: 'Request status',
  contentType: 'movie',
});
const unsupplied = finding({
  kind: 'no-provider',
  ruleLabel: 'Watched',
  supplierLabels: ['Tautulli', 'Plex', 'Jellyfin'],
  offered: true,
});
const signedOff = finding({ kind: 'no-data', ruleLabel: 'Has issue', contentType: 'movie' });

const readiness = (over: Partial<AutomationReadiness>): AutomationReadiness => ({
  schedule: 'runs',
  runNow: 'runs',
  blocks: { needsFix: [], awaitingSignOff: [], signedOff: [] },
  problems: [],
  count: 214,
  contentType: 'movie',
  records: [],
  ...over,
});

const Frame = ({ children }: { children: React.ReactNode }) => (
  <div className="p-6 max-w-4xl">{children}</div>
);
const noop = () => {};

export const BlocksMixed: Story = () => (
  <Frame>
    <ReadinessBlocks
      readiness={readiness({
        blocks: { needsFix: [unsupplied], awaitingSignOff: [noData], signedOff: [signedOff] },
      })}
      onSignOff={noop}
    />
  </Frame>
);

export const BlocksAutomationProblem: Story = () => (
  <Frame>
    <ReadinessBlocks
      readiness={readiness({
        problems: ["Radarr instance 1, this automation's provider, is not an active provider"],
      })}
      onSignOff={noop}
    />
  </Frame>
);

export const RunCheckCounted: Story = () => (
  <Frame>
    <RunCheck
      readiness={readiness({})}
      taskLabel="Delete movie + files"
      destructive
      onConfirm={noop}
      onCancel={noop}
      onRetry={noop}
    />
  </Frame>
);

export const RunCheckAsks: Story = () => (
  <Frame>
    <RunCheck
      readiness={readiness({
        schedule: 'blocked',
        runNow: 'asks',
        blocks: { needsFix: [], awaitingSignOff: [noData], signedOff: [] },
      })}
      taskLabel="Delete movie + files"
      destructive
      onConfirm={noop}
      onCancel={noop}
      onRetry={noop}
    />
  </Frame>
);

/**
 * The row's check already says the run will be skipped: the confirmation lists why, with how
 * current that check is.
 */
export const RunConfirmationSkipped: Story = () => (
  <Frame>
    <RunCheck
      readiness={readiness({
        problems: ["Radarr instance 1, this automation's provider, is not an active provider"],
        blocks: { needsFix: [unsupplied], awaitingSignOff: [], signedOff: [] },
        records: [
          {
            providerId: 2,
            provider: 'Radarr 4K',
            kind: 'catalog',
            refreshedAt: 1_794_800_000,
            failedAt: 1_794_816_000,
            error: 'Timed out',
          },
        ],
      })}
      taskLabel="Delete movie + files"
      destructive
      onConfirm={noop}
      onCancel={noop}
      onRetry={noop}
    />
  </Frame>
);

export const RunCheckCountFailed: Story = () => (
  <Frame>
    <RunCheck
      readiness={readiness({ count: null, countError: 'Radarr could not be reached' })}
      taskLabel="Delete movie + files"
      destructive
      onConfirm={noop}
      onCancel={noop}
      onRetry={noop}
    />
  </Frame>
);

/**
 * Run Now of a destructive task before the row's check has answered: it names the task as
 * destructive and can be confirmed at once.
 */
export const RunConfirmation: Story = () => (
  <Frame>
    <RunCheck
      taskLabel="Delete movie + files"
      destructive
      onConfirm={noop}
      onCancel={noop}
      onRetry={noop}
    />
  </Frame>
);

/** The check started at open failed: no earlier count is shown, only the failure and Retry. */
export const RunCheckCheckFailed: Story = () => (
  <Frame>
    <RunCheck
      failed
      taskLabel="Delete movie + files"
      destructive
      onConfirm={noop}
      onCancel={noop}
      onRetry={noop}
    />
  </Frame>
);
