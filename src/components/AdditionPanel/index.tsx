import { MediaPoster } from '@app/components/MediaPoster';
import SidePanel from '@app/components/SidePanel';
import { cn } from '@app/lib/utils/cn';
import type { Addition } from '@contract/additions';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import styles from './AdditionPanel.module.css';
import ThemeEvidence from './ThemeEvidence';

/** One film the library does not hold: where to open it, and the evidence of each theme it matches. */
export default function AdditionPanel({
  addition,
  onClose,
}: {
  /** The film shown; `null` keeps the panel closed. */
  addition: Addition | null;
  onClose: () => void;
}) {
  return (
    <SidePanel
      open={addition !== null}
      onClose={onClose}
      title={addition?.title ?? ''}
      subtitle={addition?.year}
    >
      {addition && <Reasons key={addition.tmdbId} addition={addition} />}
    </SidePanel>
  );
}

function Reasons({ addition }: { addition: Addition }) {
  const [openTheme, setOpenTheme] = useState(addition.themes[0]?.name);
  const open = addition.themes.find((theme) => theme.name === openTheme);

  return (
    <div className={styles.reasons}>
      <div className={styles.film}>
        {addition.poster !== undefined && (
          <MediaPoster src={addition.poster} alt="" className={styles.poster} />
        )}
        <div className={styles.act}>
          <a href={addition.link} target="_blank" rel="noreferrer" className={styles.link}>
            {`Open in ${addition.finder}`}
            <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
            <span className="sr-only">(new tab)</span>
          </a>
          <p className={styles.note}>
            A film you add leaves this list after your library's next refresh.
          </p>
        </div>
      </div>
      <div>
        <h3 className={styles.heading}>Themes it shares, and how many of yours are watched</h3>
        <div className={styles.themes}>
          {addition.themes.map((theme) => {
            const isOpen = theme.name === openTheme;
            return (
              <button
                key={theme.name}
                type="button"
                aria-pressed={isOpen}
                onClick={() => setOpenTheme(theme.name)}
                className={cn(styles.theme, isOpen && styles.themeOpen)}
              >
                {theme.name}{' '}
                <span className={styles.count}>
                  {`${theme.watched} of ${theme.held}`}
                  <span className="sr-only"> watched</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {open && <ThemeEvidence key={open.name} theme={open} />}
    </div>
  );
}
