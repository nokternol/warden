import Badge from '@app/components/Badge';

/**
 * A destructive automation's large share, flagged for the owner to review under its row, around
 * the row's statement of how many titles a run would act on, of how many its provider can act on.
 * A flag never stops a run.
 */
export default function LargeShareFlag({ children }: { children: React.ReactNode }) {
  return (
    <section
      aria-label="Flagged for review"
      className="mt-3 space-y-1.5 rounded border border-warning/40 bg-warning/10 px-3 py-2.5"
    >
      <Badge variant="warning" size="sm">
        Flagged for review
      </Badge>
      {children}
    </section>
  );
}
