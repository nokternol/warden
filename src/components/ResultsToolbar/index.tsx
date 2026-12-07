import type { CardDensity } from '@app/hooks/useCardDensity';
import { cn } from '@app/lib/utils/cn';
import {
  SORT_DEFAULT,
  SORT_FIELDS,
  type Sort,
  type SortField,
  sortFor,
  sortParts,
} from '@contract/media';
import type { ContentType } from '@contract/schemas';
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

// ─── Density icons ────────────────────────────────────────────────────────────

function GridIcon2x2() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <path d="M3 12h18M12 3v18" />
    </svg>
  );
}

function GridIcon3x3() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
    </svg>
  );
}

function GridIcon4x3() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <path d="M3 9h18M3 15h18M7.5 3v18M12 3v18M16.5 3v18" />
    </svg>
  );
}

function GridIcon5x3() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <path d="M3 9h18M3 15h18M6.6 3v18M10.2 3v18M13.8 3v18M17.4 3v18" />
    </svg>
  );
}

// ─── Sort bar ─────────────────────────────────────────────────────────────────

function SortFieldPicker({
  field,
  onChange,
  isNonDefault,
}: {
  field: SortField;
  onChange: (f: SortField) => void;
  isNonDefault: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Focus the currently-selected item when the menu opens
  useEffect(() => {
    if (!open) return;
    const selectedIndex = SORT_FIELDS.findIndex((f_) => f_.field === field);
    itemRefs.current[selectedIndex >= 0 ? selectedIndex : 0]?.focus();
  }, [open, field]);

  const handleMenuKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      itemRefs.current[(index + 1) % SORT_FIELDS.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      itemRefs.current[(index - 1 + SORT_FIELDS.length) % SORT_FIELDS.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      itemRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      itemRefs.current[SORT_FIELDS.length - 1]?.focus();
    }
  };

  const currentLabel = SORT_FIELDS.find((f_) => f_.field === field)?.label;

  return (
    <div ref={ref} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Sort by"
        className={cn(
          'flex items-center gap-1 text-xs font-medium px-1.5 py-1 max-sm:min-h-[44px] rounded transition-colors',
          isNonDefault
            ? 'text-primary-text hover:text-primary-text'
            : 'text-text-secondary hover:text-text-primary'
        )}
      >
        {currentLabel}
        <ChevronDown
          size={12}
          strokeWidth={2.5}
          className="opacity-50 flex-shrink-0"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Sort by"
          className="absolute top-full left-0 mt-1 bg-surface-elevated border border-border rounded-md shadow-lg py-1 z-20 min-w-[80px]"
        >
          {SORT_FIELDS.map((opt, index) => (
            <button
              key={opt.field}
              ref={(el) => {
                itemRefs.current[index] = el;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={field === opt.field}
              onClick={() => {
                onChange(opt.field);
                setOpen(false);
              }}
              onKeyDown={(e) => handleMenuKeyDown(e, index)}
              className={cn(
                'w-full text-left px-3 py-1.5 max-sm:min-h-[44px] text-xs transition-colors focus:bg-surface-panel',
                field === opt.field
                  ? 'text-primary-text font-medium'
                  : 'text-text-secondary hover:bg-surface-panel'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The bar above the results: the order titles are shown in, how many there are, and the card size.
 */
export function ResultsToolbar({
  sort,
  onSortChange,
  count,
  tab,
  isLoading,
  failed,
  density,
  onDensityChange,
}: {
  sort: Sort;
  onSortChange: (sort: Sort) => void;
  count: number;
  tab: ContentType;
  isLoading: boolean;
  failed: boolean;
  density: CardDensity;
  onDensityChange: (d: CardDensity) => void;
}) {
  const { field, direction: dir } = sortParts(sort);
  const isNonDefault = sort !== SORT_DEFAULT;

  const handleFieldChange = (f: SortField) => onSortChange(sortFor(f, dir));
  const handleDirToggle = () => onSortChange(sortFor(field, dir === 'asc' ? 'desc' : 'asc'));

  return (
    <div
      role="toolbar"
      aria-label="Sort and result count"
      className="flex items-center justify-between px-4 sm:px-6 py-2 bg-surface-panel border-b border-border"
    >
      <div className="flex items-center gap-0.5">
        <span className="text-xs text-text-muted select-none mr-0.5">Sort:</span>
        <SortFieldPicker field={field} onChange={handleFieldChange} isNonDefault={isNonDefault} />
        <button
          type="button"
          onClick={handleDirToggle}
          aria-label={dir === 'asc' ? 'Sort descending' : 'Sort ascending'}
          className={cn(
            'flex items-center justify-center size-11 sm:size-6 rounded transition-colors',
            isNonDefault
              ? 'text-primary-text hover:text-primary-text'
              : 'text-text-muted hover:text-text-secondary'
          )}
        >
          {dir === 'asc' ? (
            <ArrowUp size={14} strokeWidth={2.5} aria-hidden="true" />
          ) : (
            <ArrowDown size={14} strokeWidth={2.5} aria-hidden="true" />
          )}
        </button>
      </div>

      <div className="flex items-center gap-3">
        {/* Card density toggle */}
        <div
          className="hidden md:flex items-center border border-border rounded-md overflow-hidden"
          role="group"
          aria-label="Card density"
        >
          {(
            [
              { value: 'large', label: 'Large card size', Icon: GridIcon2x2 },
              { value: 'normal', label: 'Normal card size', Icon: GridIcon3x3 },
              { value: 'compact', label: 'Compact card size', Icon: GridIcon4x3 },
              { value: 'mini', label: 'Mini card size', Icon: GridIcon5x3 },
            ] as const
          ).map(({ value, label, Icon }, i) => (
            <button
              key={value}
              type="button"
              aria-label={label}
              aria-pressed={density === value}
              onClick={() => onDensityChange(value)}
              className={cn(
                'flex items-center justify-center w-7 h-7 transition-colors',
                i > 0 && 'border-l border-border',
                density === value
                  ? 'bg-primary text-on-primary'
                  : 'text-text-muted hover:text-text-secondary hover:bg-surface-hover'
              )}
            >
              <Icon />
            </button>
          ))}
        </div>

        <div aria-live="polite" aria-atomic="true" className="flex items-center">
          {isLoading ? (
            <span className="inline-block h-3 w-16 rounded bg-surface-elevated animate-pulse" />
          ) : failed ? null : (
            <span className="text-xs text-text-muted tabular-nums">
              <span className="text-text-secondary font-medium">{count.toLocaleString()}</span>{' '}
              {tab === 'movie' ? 'movies' : 'series'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default ResultsToolbar;
