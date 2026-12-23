import type { AutomationReadiness } from '@contract/automations';
import {
  describeFinding,
  type FindingDescription,
  type ReadinessFinding,
} from '@contract/readiness';
import type { Story } from '@ladle/react';
import { automationReadiness, readinessFinding, refreshRecord } from '@tests/factories/anyProgram';
import ReadinessBlocks from './ReadinessBlocks';
import RunConfirmation from './RunConfirmation';
import WouldActOn from './WouldActOn';

const finding = (description: FindingDescription): ReadinessFinding =>
  readinessFinding({
    id: JSON.stringify(description),
    kind: description.kind,
    providerIds: [],
    ...describeFinding(description),
  });

const unsupplied = finding({
  kind: 'no-provider',
  ruleLabel: 'Watched',
  supplierLabels: ['Tautulli', 'Plex', 'Jellyfin'],
  offered: true,
});

const readiness = (over: Partial<AutomationReadiness>): AutomationReadiness =>
  automationReadiness({ count: 214, ...over });

const Frame = ({ children }: { children: React.ReactNode }) => (
  <div className="p-6 max-w-4xl">{children}</div>
);
const noop = () => {};

export const BlocksNeedsFix: Story = () => (
  <Frame>
    <ReadinessBlocks
      readiness={readiness({
        needsFix: [unsupplied],
      })}
    />
  </Frame>
);

export const BlocksAutomationProblem: Story = () => (
  <Frame>
    <ReadinessBlocks
      readiness={readiness({
        problems: ["Radarr instance 1, this automation's provider, is not an active provider"],
      })}
    />
  </Frame>
);

/** A destructive run would act on most of what its provider can act on: flagged, never stopped. */
export const LargeShareFlagged: Story = () => (
  <Frame>
    <WouldActOn automationId={1} readiness={readiness({ count: 30, largeShare: { of: 40 } })} />
  </Frame>
);

/** Some titles are left out for an unknown fact: the count and the sentence show side by side. */
export const WouldActOnSomeLeftOut: Story = () => (
  <Frame>
    <WouldActOn
      automationId={1}
      readiness={readiness({ count: 3, leftOut: { count: 2, facts: ['Watched'] } })}
    />
  </Frame>
);

/** Every title is left out for an unknown fact: nothing to open, and the sentence says why. */
export const WouldActOnAllLeftOut: Story = () => (
  <Frame>
    <WouldActOn
      automationId={1}
      readiness={readiness({ count: 0, leftOut: { count: 2, facts: ['Watched'] } })}
    />
  </Frame>
);

/**
 * The row's check already says the run will be skipped: the confirmation lists why, with how
 * current that check is.
 */
export const RunConfirmationSkipped: Story = () => (
  <Frame>
    <RunConfirmation
      readiness={readiness({
        problems: ["Radarr instance 1, this automation's provider, is not an active provider"],
        needsFix: [unsupplied],
        records: [
          refreshRecord({
            providerId: 2,
            provider: 'Radarr 4K',
            refreshedAt: 1_794_800_000,
            failedAt: 1_794_816_000,
            error: 'Timed out',
          }),
        ],
      })}
      taskLabel="Delete movie + files"
      onConfirm={noop}
      onCancel={noop}
    />
  </Frame>
);

/**
 * Run Now of a destructive task before the row's check has answered: it names the task as
 * destructive and can be confirmed at once.
 */
export const RunConfirmationUnanswered: Story = () => (
  <Frame>
    <RunConfirmation taskLabel="Delete movie + files" onConfirm={noop} onCancel={noop} />
  </Frame>
);

/** Run Now of a task the provider no longer offers: it says the task may be destructive. */
export const RunConfirmationTaskNotOffered: Story = () => (
  <Frame>
    <RunConfirmation onConfirm={noop} onCancel={noop} />
  </Frame>
);
