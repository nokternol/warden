import AsOfLine from '@app/components/AsOfLine';
import Button from '@app/components/Button';
import type { AutomationReadiness } from '@contract/automations';

/**
 * The confirmation a Run Now of a destructive task asks for. It names the task as destructive, or
 * says a task the provider no longer offers may be destructive, and lists the reasons the row's
 * check already holds that the run will be skipped, with how current that check is. It reads nothing itself and can be confirmed at once, whether or not the row's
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
  /** The offered task's label; absent when the provider no longer offers the task. */
  taskLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const reasons = readiness
    ? [...readiness.problems, ...readiness.needsFix.map((f) => f.message)]
    : [];

  return (
    <div className="mt-3 lg:col-span-full space-y-2 rounded border border-warning/40 bg-warning/10 px-3 py-2.5">
      <p className="text-sm text-text-primary">
        {taskLabel
          ? `${taskLabel} is destructive.`
          : 'This task is no longer offered and may be destructive.'}
      </p>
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
      {readiness && <AsOfLine records={readiness.records} />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" variant="danger" size="sm" onClick={onConfirm}>
          Run now
        </Button>
      </div>
    </div>
  );
}
