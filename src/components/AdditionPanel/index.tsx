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
  const [openTheme, setOpenTheme] = useState<string | null>(addition.themes[0]?.name ?? null);
  const open = addition.themes.find((theme) => theme.name === openTheme);

  return (
    <div className={styles.reasons}>
      <a href={addition.link} target="_blank" rel="noreferrer" className={styles.link}>
        {`Open in ${addition.finder}`}
        <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
        <span className="sr-only">(new tab)</span>
      </a>
      <div>
        <h3 className={styles.heading}>Matches your viewers' themes</h3>
        <div className={styles.themes}>
          {addition.themes.map((theme) => {
            const isOpen = theme.name === openTheme;
            return (
              <button
                key={theme.name}
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenTheme(isOpen ? null : theme.name)}
                className={cn(styles.theme, isOpen && styles.themeOpen)}
              >
                {theme.name}
              </button>
            );
          })}
        </div>
      </div>
      {open && <ThemeEvidence key={open.name} theme={open} />}
    </div>
  );
}
