import AsyncBoundary from '@app/components/AsyncBoundary';
import { useThemeEvidence } from '@app/hooks/useThemeEvidence';
import { viewerPlaysOf } from '@app/lib/viewerPlays';
import type { AdditionTheme, ThemeEvidence as Evidence } from '@contract/additions';
import { useEffect, useRef, useState } from 'react';
import styles from './AdditionPanel.module.css';

/** How many watched films are listed before the rest are asked for. */
const FILMS_SHOWN = 10;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

type Film = Evidence['titles'][number];

/** Whether every play of the film is known to be some named viewer's. */
function isFullyNamed(film: Film): boolean {
  return film.viewers.reduce((plays, viewer) => plays + viewer.plays, 0) >= film.playCount;
}

/**
 * How much of the theme is watched, from its counts. It says by how many viewers only when every
 * play has a name: a bare play total may be one person's or several.
 */
function summaryOf(theme: AdditionTheme, watched: readonly Film[]): string {
  const films = plural(theme.held, 'film', 'films');
  const viewers = watched.every(isFullyNamed)
    ? `, by ${plural(theme.viewers, 'viewer', 'viewers')}`
    : '';
  return `${theme.watched} of your ${films} with this theme watched${viewers}.`;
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
  const firstOfRest = useRef<HTMLLIElement>(null);
  // The button that asked for the rest is gone, so focus goes on to the first film it brought.
  useEffect(() => {
    if (showAll) firstOfRest.current?.focus();
  }, [showAll]);
  const watched = evidence.titles.filter((t) => t.playCount > 0);
  const shown = showAll ? watched : watched.slice(0, FILMS_SHOWN);

  return (
    <div className={styles.evidence} role="region" aria-label={theme.name}>
      <p className={styles.summary}>{summaryOf(theme, watched)}</p>
      <ul className={styles.films}>
        {shown.map((film, position) => (
          <li
            key={`${film.title}-${film.year ?? ''}`}
            ref={position === FILMS_SHOWN ? firstOfRest : undefined}
            tabIndex={position === FILMS_SHOWN ? -1 : undefined}
            className={styles.watchedFilm}
          >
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
