import { cn } from '@app/lib/utils/cn';
import type { Addition } from '@contract/additions';
import { useState } from 'react';
import styles from './AdditionRow.module.css';
import ThemeEvidence from './ThemeEvidence';

/** How many themes a row shows before the rest are asked for. */
const THEMES_SHOWN = 4;

export interface AdditionRowProps {
  addition: Addition;
  /** The theme shown open at first, by name; the row's toggles still work. */
  defaultOpen?: string;
}

/** One film the library does not hold, with the library's themes it matches and their evidence. */
export default function AdditionRow({ addition, defaultOpen }: AdditionRowProps) {
  const [openTheme, setOpenTheme] = useState<string | null>(defaultOpen ?? null);
  const [showAll, setShowAll] = useState(false);
  const themes = showAll ? addition.themes : addition.themes.slice(0, THEMES_SHOWN);
  const hidden = addition.themes.length - themes.length;
  const open = addition.themes.find((t) => t.name === openTheme);

  return (
    <li className={styles.row}>
      <p className={styles.title}>
        <a
          href={addition.link}
          target="_blank"
          rel="noreferrer"
          aria-label={`${addition.title}, opens in a new tab`}
          className={styles.link}
        >
          {addition.title}
        </a>
        {addition.year !== undefined && <span className={styles.year}> {addition.year}</span>}
      </p>
      <div className={styles.themes}>
        <span className={styles.label}>Matches</span>
        {themes.map((theme) => {
          const isOpen = openTheme === theme.name;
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
        {!showAll && hidden > 0 && (
          <button type="button" className={styles.showMore} onClick={() => setShowAll(true)}>
            {`Show ${hidden} more`}
          </button>
        )}
      </div>
      {open && <ThemeEvidence key={open.name} theme={open} />}
    </li>
  );
}
