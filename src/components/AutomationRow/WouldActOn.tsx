import TitleList from '@app/components/TitleList';
import { useMatches } from '@app/hooks/useMatches';
import { useState } from 'react';

/**
 * How many titles an automation's run would act on now, from the row's check, opening in one step
 * to the titles themselves.
 */
export default function WouldActOn({
  automationId,
  count,
}: { automationId: number; count: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 space-y-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="text-sm text-text-primary underline underline-offset-2 hover:text-text-secondary"
      >
        Would act on {count} {count === 1 ? 'title' : 'titles'}
      </button>
      {open && <Matches automationId={automationId} />}
    </div>
  );
}

function Matches({ automationId }: { automationId: number }) {
  const { matches, ...pages } = useMatches(automationId);
  const titles = matches?.map((m) => ({ key: m.mediaItemId, title: m.title, year: m.year }));
  return (
    <TitleList
      pages={{ ...pages, titles }}
      what="what this would act on"
      empty="Nothing matches now."
    />
  );
}
