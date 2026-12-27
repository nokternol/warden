import AsyncBoundary from '@app/components/AsyncBoundary';
import { useThemeEvidence } from '@app/hooks/useThemeEvidence';
import { viewerPlaysOf } from '@app/lib/viewerPlays';
import type { AdditionTheme, ThemeEvidence as Evidence } from '@contract/additions';
import { useState } from 'react';
import styles from './AdditionRow.module.css';

/** How many watched films are listed before the rest are asked for. */
const FILMS_SHOWN = 10;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The sentence that says how much of the theme the viewers watch, from the theme's counts. */
function summaryOf(theme: AdditionTheme): string {
  return `${theme.watched} of your ${plural(theme.held, 'film', 'films')} ${
    theme.name
  } watched, by ${plural(theme.viewers, 'viewer', 'viewers')}.`;
}

/** The watched films of one theme, and the summary of its counts. Loads only once it is shown. */
export default function ThemeEvidence({ theme }: { theme: AdditionTheme }) {
  const { evidence, error, refresh } = useThemeEvidence(theme.name);
  return (
    <AsyncBoundary
      data={evidence}
      error={error}
      onRetry={() => refresh()}
      what="this theme"
      isEmpty={() => false}
      empty={null}
    >
      {(data) => <EvidenceBody theme={theme} evidence={data} />}
    </AsyncBoundary>
  );
}

function EvidenceBody({ theme, evidence }: { theme: AdditionTheme; evidence: Evidence }) {
  const [showAll, setShowAll] = useState(false);
  const watched = evidence.titles.filter((t) => t.playCount > 0);
  const shown = showAll ? watched : watched.slice(0, FILMS_SHOWN);

  return (
    <div className={styles.evidence} role="region" aria-label={theme.name}>
      <p className={styles.summary}>{summaryOf(theme)}</p>
      <ul className={styles.films}>
        {shown.map((film) => (
          <li key={`${film.title}-${film.year ?? ''}`}>
            <span className={styles.filmTitle}>
              {film.title}
              {film.year !== undefined && ` (${film.year})`}
            </span>{' '}
            <span className={styles.filmViewers}>
              {viewerPlaysOf(film.viewers, film.playCount)}
            </span>
          </li>
        ))}
      </ul>
      {!showAll && watched.length > FILMS_SHOWN && (
        <button type="button" className={styles.showMore} onClick={() => setShowAll(true)}>
          {`Show all ${watched.length} watched films`}
        </button>
      )}
    </div>
  );
}
