import AsOfLine from '@app/components/AsOfLine';
import Button from '@app/components/Button';
import type { AutomationReadiness } from '@contract/automations';

/**
 * The confirmation a Run Now of a destructive task asks for. It names the task as destructive and
 * lists the reasons the row's check already holds that the run will be skipped, with how current
 * that check is. It reads nothing itself and can be confirmed at once, whether or not the row's
 * check has answered: the run decides on the copy as it stands and records any skip.
 */
export default function RunConfirmation({
  readiness,
  taskLabel,
  onConfirm,
  onCancel,
}: {
  /** The check the row already holds; absent until it answers. */
  readiness?: AutomationReadiness;
  taskLabel: string;
  onConfirm: (consentedFindings: string[]) => void;
  onCancel: () => void;
}) {
  const awaiting = readiness?.blocks.awaitingSignOff ?? [];
  const asks = readiness?.runNow === 'asks';
  const reasons = readiness
    ? [...readiness.problems, ...readiness.blocks.needsFix.map((f) => f.message)]
    : [];

  return (
    <div className="mt-3 lg:col-span-full space-y-2 rounded border border-warning/40 bg-warning/10 px-3 py-2.5">
      <p className="text-sm text-text-primary">{taskLabel} is destructive.</p>
      {reasons.length > 0 && (
        <div className="text-sm text-text-primary">
          <p>This run will be skipped:</p>
          <ul className="list-disc pl-5">
            {reasons.map((reason) => (
              <li key={reason} className="break-words">
                {reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      {asks && (
        <div className="text-sm text-text-primary">
          <p>There appears to be no data for:</p>
          <ul className="list-disc pl-5">
            {awaiting.map((f) => (
              <li key={f.id} className="break-words">
                {f.message}
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-secondary">
            Proceed applies to this run only; its schedule still waits for sign-off.
          </p>
        </div>
      )}
      {readiness && <AsOfLine records={readiness.records} />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="danger"
          size="sm"
          onClick={() => onConfirm(asks ? awaiting.map((f) => f.id) : [])}
        >
          {asks ? 'Proceed' : 'Run now'}
        </Button>
      </div>
    </div>
  );
}
