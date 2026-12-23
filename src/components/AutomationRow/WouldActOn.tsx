import AsOfLine from '@app/components/AsOfLine';
import TitleList from '@app/components/TitleList';
import { useMatches } from '@app/hooks/useMatches';
import type { AutomationReadiness } from '@contract/automations';
import { describeLeftOut } from '@contract/readiness';
import { useState } from 'react';
import LargeShareFlag from './LargeShareFlag';

/**
 * What an automation's run would act on now, from the row's check: how many titles, opening in one
 * step to the titles themselves and how current the copy they come from is. A large share the check
 * flags is stated in the flag's one sentence, so the count is said once. A run that would act on
 * nothing has nothing to open, and a count the check could not make says why instead. Titles the
 * run leaves out for an unknown fact are said beside the count.
 */
export default function WouldActOn({
  automationId,
  readiness: { count, countError, largeShare, leftOut },
}: {
  automationId: number;
  readiness: Pick<AutomationReadiness, 'count' | 'countError' | 'largeShare' | 'leftOut'>;
}) {
  return (
    <>
      <Count
        automationId={automationId}
        count={count}
        countError={countError}
        largeShare={largeShare}
      />
      {leftOut && (
        <p className="mt-2 text-sm text-text-secondary break-words">{describeLeftOut(leftOut)}</p>
      )}
    </>
  );
}

function Count({
  automationId,
  count,
  countError,
  largeShare,
}: {
  automationId: number;
  count: AutomationReadiness['count'];
  countError: AutomationReadiness['countError'];
  largeShare: AutomationReadiness['largeShare'];
}) {
  if (count === null) {
    return (
      <p className="mt-3 text-sm text-text-secondary break-words">
        Couldn't work out what this would act on: {countError}
      </p>
    );
  }
  if (count === 0) return <p className="mt-3 text-sm text-text-primary">Would act on no titles</p>;
  if (largeShare) {
    return (
      <LargeShareFlag>
        <MatchesOpener automationId={automationId}>
          Would act on {count} of {largeShare.of} titles, more than half the library.
        </MatchesOpener>
      </LargeShareFlag>
    );
  }
  return (
    <MatchesOpener automationId={automationId}>
      Would act on {count} {count === 1 ? 'title' : 'titles'}
    </MatchesOpener>
  );
}

/** A statement of what the run would act on that opens, in place, the titles it means. */
function MatchesOpener({
  automationId,
  children,
}: {
  automationId: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 space-y-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="text-sm text-text-primary underline underline-offset-2 hover:text-text-secondary"
      >
        {children}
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
