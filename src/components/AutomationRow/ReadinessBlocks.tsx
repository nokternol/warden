import Badge from '@app/components/Badge';
import type { AutomationReadiness } from '@contract/automations';

/**
 * What stops an automation, listed under its row: its own problems and the filter findings that
 * need a fix, each finding with what clears it. A run on either trigger is skipped while any is
 * listed.
 */
export default function ReadinessBlocks({
  readiness: { needsFix, problems },
}: {
  readiness: Pick<AutomationReadiness, 'needsFix' | 'problems'>;
}) {
  const lines: { id: string; text: string; detail?: string }[] = [
    ...problems.map((text) => ({ id: text, text })),
    ...needsFix.map((f) => ({ id: f.id, text: f.message, detail: f.clears })),
  ];
  if (lines.length === 0) return null;

  return (
    <div className="mt-3 space-y-3 rounded border border-warning/40 bg-warning/10 px-3 py-2.5">
      <section aria-label="Needs fix" className="space-y-1.5">
        <Badge variant="error" size="sm">
          Needs fix
        </Badge>
        <ul className="space-y-1.5">
          {lines.map((line) => (
            <li key={line.id} className="break-words text-sm text-text-primary">
              {line.text}
              {line.detail && (
                <span className="block text-xs text-text-secondary">{line.detail}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
