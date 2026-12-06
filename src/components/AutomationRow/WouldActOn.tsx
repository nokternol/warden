import AsOfLine from '@app/components/AsOfLine';
import TitleList from '@app/components/TitleList';
import { useMatches } from '@app/hooks/useMatches';
import { useState } from 'react';

/**
 * How many titles an automation's run would act on now, from the row's check, opening in one step
 * to the titles themselves and how current the copy they come from is. A large share the check flags is stated in the same sentence, so the
 * count is said once. A run that would act on nothing has nothing to open.
 */
export default function WouldActOn({
  automationId,
  count,
  of,
}: {
  automationId: number;
  count: number;
  /** What a large share is of, when the check flags one. */
  of?: number;
}) {
  const [open, setOpen] = useState(false);
  if (count === 0) return <p className="mt-3 text-sm text-text-primary">Would act on no titles</p>;
  return (
    <div className="mt-3 space-y-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="text-sm text-text-primary underline underline-offset-2 hover:text-text-secondary"
      >
        {of === undefined
          ? `Would act on ${count} ${count === 1 ? 'title' : 'titles'}`
          : `Would act on ${count} of ${of} titles, more than half the library.`}
      </button>
      {open && <Matches automationId={automationId} />}
    </div>
  );
}

function Matches({ automationId }: { automationId: number }) {
  const { matches, records, ...pages } = useMatches(automationId);
  const titles = matches?.map((m) => ({ key: m.mediaItemId, title: m.title, year: m.year }));
  return (
    <>
      <TitleList
        pages={{ ...pages, titles }}
        what="what this would act on"
        empty="Nothing matches now."
      />
      {records && <AsOfLine records={records} />}
    </>
  );
}
