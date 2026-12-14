import type { MediaSourceDescriptor } from '@app/hooks/useMediaSources';
import type { FilterChange } from '@app/hooks/useMediaView';
import { type ContentScope, scopeOf } from '@app/lib/mediaUrl';
import { parseStrings, toCsv } from '@app/lib/multiValueFilter';
import { cn } from '@app/lib/utils/cn';
import type { MediaRuleDescriptor } from '@contract/media';
import { type ContentType, DataTypes, type Filter, type RangeValue } from '@contract/schemas';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { MobileRangeInputs } from '../filters/MobileRangeInputs';
import { MultiSelectFilter } from '../filters/MultiSelectFilter';
import { NumberRangeFilter } from '../filters/NumberRangeFilter';
import { OptionFilter } from '../filters/OptionFilter';
import { TextFilter } from '../filters/TextFilter';
import type { PickerEntry } from './FilterPicker';
import { FilterPicker } from './FilterPicker';
import { type InstanceOption, optionKey, selectedKeys, storedSelection } from './instanceSelection';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MediaFilterBarProps {
  /** Every offered rule's descriptor from `useMediaRules()` — the single source of what controls exist. */
  rules: MediaRuleDescriptor[];
  /** Each content type's filters, as the Media view reads them. */
  filters: Record<ContentType, Filter[]>;
  /** Each content type's filters as the newest address asked for holds them, what typed inputs show. */
  askedFilters: Record<ContentType, Filter[]>;
  /** Changes one rule's filter to a whole value; `undefined` removes it. */
  onFilterChange: (rule: MediaRuleDescriptor, value: Filter['value'] | undefined) => void;
  /** Changes one rule's filter once the owner pauses typing it. */
  onFilterType: (rule: MediaRuleDescriptor, change: FilterChange) => void;
  clearAll: () => void;
  onSaveQuery?: () => void;
  isActive: boolean;
  /** Active-instance counts per content type — drives grouped, instance-qualified rendering
   *  for `instanceScoped` rules (§10). With zero or one instance every rule renders exactly
   *  as it did before this existed. */
  sources?: Record<ContentType, MediaSourceDescriptor>;
  /** Scopes visible filter groups to the active tab. Omit to show all. */
  activeTab?: ContentType;
  /** Mobile bottom sheet open state */
  mobileOpen?: boolean;
  /** Callback to close the mobile bottom sheet */
  onMobileClose?: () => void;
}

// ─── FilterGroup ──────────────────────────────────────────────────────────────
//
// Labeled container for one section of rules, headed by the section heading the
// rules' descriptors name. Keeps a section's controls together when the bar wraps.

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-divider bg-surface-bg/40 px-2.5 py-1">
      <span className="text-xs font-semibold uppercase tracking-wider text-text-muted whitespace-nowrap select-none">
        {label}
      </span>
      <span className="h-4 w-px bg-divider flex-shrink-0" aria-hidden="true" />
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">{children}</div>
    </div>
  );
}

// ─── ChipX — clear icon for the active-condition chips ────────────────────────

function ChipX() {
  return (
    <svg
      viewBox="0 0 10 10"
      className="w-2.5 h-2.5 flex-shrink-0 opacity-70"
      fill="none"
      aria-hidden="true"
    >
      <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

// ─── Rule grouping — the descriptor names its section heading ───────────────
//
// Each rule renders under its descriptor's `group` heading, in the order the
// headings first appear in `rules`. Rules with no group are always shown, first,
// outside every section, each with its data-type control. The active tab shows
// only the rules an active provider supplies for its content type.

interface ScopedRule {
  rule: MediaRuleDescriptor;
  scope: ContentScope;
}

type RuleSection = [heading: string, entries: ScopedRule[]];

/** Whether the tab on screen shows a control for the rule: an active provider supplies it for the
 *  tab's content type (any content type when no tab is given). */
function suppliedOnTab(
  rule: MediaRuleDescriptor,
  activeTab: MediaFilterBarProps['activeTab']
): boolean {
  if (activeTab === undefined) return rule.suppliedFor.length > 0;
  return rule.suppliedFor.includes(activeTab);
}

function sectionsOf(
  rules: MediaRuleDescriptor[],
  activeTab: MediaFilterBarProps['activeTab']
): RuleSection[] {
  const sections = new Map<string, ScopedRule[]>();
  for (const rule of rules) {
    const scope = scopeOf(rule);
    if (!rule.group || !suppliedOnTab(rule, activeTab)) continue;
    if (!sections.has(rule.group)) sections.set(rule.group, []);
    sections.get(rule.group)!.push({ rule, scope });
  }
  return Array.from(sections.entries());
}

// ─── Per-value display — read from the descriptor ─────────────────────────────

type DescriptorOf<D extends MediaRuleDescriptor['dataType']> = Extract<
  MediaRuleDescriptor,
  { dataType: D }
>;

/** A yes/no rule's two choices. The option control keys its buttons by text, so each choice is
 *  named by the text of its value; the bar hands on the value itself. */
function booleanOptions(rule: DescriptorOf<'boolean'>) {
  const labels = rule.valueLabels ?? { true: 'Yes', false: 'No' };
  return [
    { value: 'true' as const, label: labels.true },
    { value: 'false' as const, label: labels.false },
  ];
}

/** An id rule's options as instance options: each id with its label and the instance it names. */
function idOptions(
  rule: Extract<MediaRuleDescriptor, { dataType: 'instance-ids' }>
): InstanceOption[] {
  return (rule.options ?? []).map((o) => ({
    id: o.value,
    displayName: o.label,
    providerId: o.providerId,
    providerName: o.providerName,
  }));
}

const SPANS_INSTANCES_NOTE = "Spans multiple instances — matches within each item's own instance.";

/** Whether the rule's owning content type currently has more than one active
 *  instance — the trigger for grouped, instance-qualified rendering (§10). */
function hasMultipleInstances(
  scope: ContentScope,
  sources: Record<ContentType, MediaSourceDescriptor> | undefined
): boolean {
  if (scope === 'shared') return false;
  return (sources?.[scope]?.instances.length ?? 0) > 1;
}

// ─── Value access + range collapse ────────────────────────────────────────────

/** The rule's filter, if the view holds one. */
function filterOf(
  filters: Record<ContentType, Filter[]>,
  rule: MediaRuleDescriptor
): Filter | undefined {
  const contentType = rule.contentTypes[0] as ContentType;
  return filters[contentType]?.find((f) => f.ruleKey === rule.key);
}

function readRangeBound(filter: Filter | undefined, bound: 'min' | 'max') {
  return filter?.dataType === DataTypes.range ? filter.value[bound] : undefined;
}

/** Collapses `{min: undefined, max: undefined}` back to `undefined` — the server rejects a range value with no bound set, so "clear both" must remove the key, not persist an empty object. */
function rangePatch(
  current: RangeValue | undefined,
  bound: 'min' | 'max',
  value: number | undefined
) {
  const next = { ...current, [bound]: value };
  return next.min === undefined && next.max === undefined ? undefined : next;
}

// ─── Active-condition formatting — one entry per active rule, generically ────

function formatRangeLabel(rule: MediaRuleDescriptor, value: RangeValue, suffix = ''): string {
  const fmt = (v: number | undefined) => (v !== undefined ? String(v) : '…');
  return `${rule.label} ${fmt(value.min)}–${fmt(value.max)}${suffix}`;
}

function conditionLabel(rule: MediaRuleDescriptor, filter: Filter): string | null {
  const { value } = filter;
  switch (rule.dataType) {
    case 'range':
      return filter.dataType === DataTypes.range ? formatRangeLabel(rule, filter.value) : null;
    case 'boolean': {
      if (typeof value !== 'boolean') return null;
      return booleanOptions(rule).find((o) => o.value === String(value))?.label ?? null;
    }
    case 'string':
    case 'number': {
      const options: readonly { value: string | number; label: string }[] | undefined =
        rule.options;
      return options
        ? (options.find((o) => o.value === value)?.label ?? null)
        : `“${String(value)}”`;
    }
    case 'instance-ids':
    case 'csv-strings': {
      const count =
        filter.dataType === DataTypes['instance-ids']
          ? filter.value.length
          : parseStrings(String(value)).length;
      return count > 0 ? `${rule.label} · ${count}` : null;
    }
    default:
      return null;
  }
}

function isFilterActive(filter: Filter | undefined): boolean {
  if (filter === undefined) return false;
  if (filter.dataType === DataTypes['instance-ids']) return filter.value.length > 0;
  if (filter.dataType === DataTypes.range) {
    return filter.value.min !== undefined || filter.value.max !== undefined;
  }
  return true;
}

// ─── Generic control ──────────────────────────────────────────────────────────
//
// One control per rule, chosen by `dataType`. Grouping decides *where* a rule
// renders; this decides *what* renders. `variant` mirrors OptionFilter's
// desktop/mobile split.

/** A free-text rule outside every section, shown as the bar's search box. */
function SearchBox({
  label,
  value,
  onChange,
  wide,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** The mobile sheet's full-width box, not the bar's compact one. */
  wide: boolean;
}) {
  return (
    <div className={cn('relative', wide ? '' : 'flex-shrink-0')}>
      <svg
        className={cn(
          'absolute top-1/2 -translate-y-1/2 text-text-muted pointer-events-none',
          wide ? 'left-3 w-4 h-4' : 'left-2.5 w-3.5 h-3.5'
        )}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
        />
      </svg>
      <input
        type="search"
        placeholder={`Filter by ${label.toLowerCase()}…`}
        aria-label={`Filter by ${label.toLowerCase()}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'bg-surface-bg border border-border-input text-text-primary placeholder:text-text-muted max-sm:text-base max-sm:min-h-[44px]',
          wide
            ? 'w-full pl-10 pr-3 py-3 rounded-lg text-sm'
            : 'pl-8 pr-3 py-1.5 rounded-md text-xs w-44'
        )}
      />
    </div>
  );
}

function RuleControl({
  rule,
  scope,
  filter,
  typedFilter,
  onChange,
  onType,
  sources,
  variant = 'segment',
}: {
  rule: MediaRuleDescriptor;
  scope: ContentScope;
  filter: Filter | undefined;
  /** The filter as the newest address asked for holds it, what a typed input shows. */
  typedFilter: Filter | undefined;
  onChange: (value: Filter['value'] | undefined) => void;
  /** Changes the value once the owner pauses typing it. */
  onType: (change: FilterChange) => void;
  sources: MediaFilterBarProps['sources'];
  variant?: 'segment' | 'chips';
}) {
  const value = filter?.value;
  const typedValue = typedFilter?.value;
  switch (rule.dataType) {
    case 'range':
      if (variant === 'chips') {
        const inputs = (
          <MobileRangeInputs
            label={rule.label}
            min={readRangeBound(typedFilter, 'min')}
            max={readRangeBound(typedFilter, 'max')}
            heldRange={rule.heldRange}
            onMinChange={(v) =>
              onType((current) => rangePatch(current as RangeValue | undefined, 'min', v))
            }
            onMaxChange={(v) =>
              onType((current) => rangePatch(current as RangeValue | undefined, 'max', v))
            }
          />
        );
        // In a section the inputs need the rule's label; outside one, its heading gives it.
        if (!rule.group) return inputs;
        return (
          <div>
            <span className="text-xs text-text-muted mb-2 block">{rule.label}</span>
            {inputs}
          </div>
        );
      }
      return (
        <NumberRangeFilter
          label={rule.label}
          min={readRangeBound(filter, 'min')}
          max={readRangeBound(filter, 'max')}
          heldRange={rule.heldRange}
          onChange={({ min, max }) =>
            onChange(min === undefined && max === undefined ? undefined : { min, max })
          }
        />
      );

    case 'boolean': {
      return (
        <OptionFilter
          variant={variant}
          options={booleanOptions(rule)}
          value={typeof value === 'boolean' ? String(value) : undefined}
          onChange={(choice) => onChange(choice === undefined ? undefined : choice === 'true')}
        />
      );
    }

    case 'string':
    case 'number': {
      const options = rule.options;
      if (!options && rule.dataType === 'string' && !rule.group) {
        return (
          <SearchBox
            label={rule.label}
            value={typedValue !== undefined ? String(typedValue) : ''}
            onChange={onType}
            wide={variant === 'chips'}
          />
        );
      }
      if (!options && rule.dataType === 'string') {
        return (
          <TextFilter
            label={rule.label}
            value={typedValue !== undefined ? String(typedValue) : undefined}
            onChange={onType}
          />
        );
      }
      if (!options) return null;
      const label = rule.shortLabel ?? rule.label;
      const control = (
        <OptionFilter
          variant={variant}
          label={variant === 'segment' ? label : undefined}
          options={options}
          value={value as string | number | undefined}
          onChange={onChange}
        />
      );
      // Chips variant has no inline label slot (unlike segment) — mirror the
      // mobile sheet's own labeled-block wrapper so "Standard/Anime/Daily"
      // still reads as "Type: ..." instead of a bare, unexplained chip row.
      if (variant !== 'chips' || !label) return control;
      return (
        <div>
          <span className="text-xs text-text-muted mb-2 block">{label}</span>
          {control}
        </div>
      );
    }

    case 'instance-ids': {
      const options = idOptions(rule);
      const grouped = rule.instanceScoped === true && hasMultipleInstances(scope, sources);
      const stored = filter?.dataType === DataTypes['instance-ids'] ? filter.value : [];
      const providerId =
        new Set(stored.map((m) => m.providerId)).size === 1 ? stored[0].providerId : undefined;
      const selected = selectedKeys(
        options,
        stored.map((m) => m.id),
        providerId
      );
      return (
        <MultiSelectFilter
          label={rule.label}
          options={options.map((o) => ({
            value: optionKey(o),
            label: o.displayName,
            group: grouped ? o.providerName : undefined,
          }))}
          selected={selected}
          spanNote={grouped ? SPANS_INSTANCES_NOTE : undefined}
          onChange={(next) => {
            const { ids, providerId } = storedSelection(options, selected, next);
            if (ids.length === 0) {
              onChange(undefined);
            } else if (providerId !== undefined) {
              onChange(ids.map((id) => ({ providerId, id })));
            } else {
              onChange(
                ids.flatMap((id) =>
                  options
                    .filter((o) => o.id === id && next.includes(optionKey(o)))
                    .map((o) => ({ providerId: o.providerId, id: o.id }))
                )
              );
            }
          }}
        />
      );
    }

    case 'csv-strings':
      return (
        <MultiSelectFilter
          label={rule.label}
          options={rule.options ?? []}
          selected={parseStrings(value as string | undefined)}
          onChange={(v) => onChange(toCsv(v))}
        />
      );

    default:
      return null;
  }
}

// ─── Main component ────────────────────────────────────────────────────────────

export function MediaFilterBar({
  rules,
  filters,
  askedFilters,
  onFilterChange,
  onFilterType,
  clearAll,
  onSaveQuery,
  isActive,
  sources,
  activeTab,
  mobileOpen = false,
  onMobileClose,
}: MediaFilterBarProps) {
  const shownRules = rules.filter((r) => suppliedOnTab(r, activeTab));
  /** Rules outside every section: always shown, first, each with its data-type control. */
  const ungroupedRules = shownRules.filter((r) => !r.group);

  const sections = useMemo(() => sectionsOf(rules, activeTab), [rules, activeTab]);

  // ─── Add-filter visibility ──────────────────────────────────────────────
  //
  // At ~70 possible fields across providers, rendering every configured rule
  // unconditionally overruns the bar. A rule renders only once it has an
  // active value (existing/deep-linked filters never silently disappear) or
  // the user explicitly added it via FilterPicker. A committed clear, through
  // the rule's own control or its chip, returns an explicitly-added rule to the
  // pool; typing never does, so an emptied input stays on screen.
  const [visibleKeys, setVisibleKeys] = useState<Set<string>>(() => new Set());

  /** An explicitly added rule whose value is cleared, by its control or its chip, returns to the pool. */
  const returnToPoolIfCleared = (rule: MediaRuleDescriptor, value: Filter['value'] | undefined) => {
    if (value === undefined) {
      setVisibleKeys((prev) => {
        const id = `${scopeOf(rule)}:${rule.key}`;
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };
  const handleRuleChange = (rule: MediaRuleDescriptor, value: Filter['value'] | undefined) => {
    onFilterChange(rule, value);
    returnToPoolIfCleared(rule, value);
  };
  /** A typed change never returns a picked rule to the pool: emptying an input mid-edit keeps it. */
  const handleRuleType = (rule: MediaRuleDescriptor, change: FilterChange) => {
    onFilterType(rule, change);
  };

  const isRuleVisible = useCallback(
    (rule: MediaRuleDescriptor, scope: ContentScope): boolean =>
      isFilterActive(filterOf(filters, rule)) || visibleKeys.has(`${scope}:${rule.key}`),
    [filters, visibleKeys]
  );

  const visibleSections = useMemo(
    () =>
      sections
        .map(
          ([heading, entries]): RuleSection => [
            heading,
            entries.filter(({ rule, scope }) => isRuleVisible(rule, scope)),
          ]
        )
        .filter(([, entries]) => entries.length > 0),
    [sections, isRuleVisible]
  );

  const pickerEntries = useMemo(
    () =>
      sections
        .map(([heading, entries]): [string, PickerEntry[]] => [
          heading,
          entries
            .filter(({ rule, scope }) => !isRuleVisible(rule, scope))
            .map(({ rule, scope }) => ({ rule, scope, group: heading })),
        ])
        .filter(([, entries]) => entries.length > 0),
    [sections, isRuleVisible]
  );

  const handlePick = (entry: PickerEntry) => {
    setVisibleKeys((prev) => new Set(prev).add(`${entry.scope}:${entry.rule.key}`));
  };

  const filterPicker =
    pickerEntries.length > 0 ? <FilterPicker entries={pickerEntries} onPick={handlePick} /> : null;

  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const dialogHeadingId = useId();
  const onMobileCloseRef = useRef(onMobileClose);
  useEffect(() => {
    onMobileCloseRef.current = onMobileClose;
  });

  useEffect(() => {
    if (mobileOpen) {
      previousFocusRef.current = document.activeElement as HTMLElement;
    } else {
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    }
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen || !dialogRef.current) return;
    const sel = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
    dialogRef.current.querySelectorAll<HTMLElement>(sel)[0]?.focus();
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const sel = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const getFocusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(sel));
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onMobileCloseRef.current?.();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = getFocusable();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  // ─── Shared sub-elements ─────────────────────────────────────────────────

  const ungroupedControl = (rule: MediaRuleDescriptor, variant: 'segment' | 'chips') => (
    <RuleControl
      key={rule.key}
      rule={rule}
      scope={scopeOf(rule)}
      filter={filterOf(filters, rule)}
      typedFilter={filterOf(askedFilters, rule)}
      onChange={(value) => handleRuleChange(rule, value)}
      onType={(change) => handleRuleType(rule, change)}
      sources={sources}
      variant={variant}
    />
  );

  const desktopSections = visibleSections.map(([heading, entries]) => (
    <FilterGroup key={heading} label={heading}>
      {entries.map(({ rule, scope }) => (
        <RuleControl
          key={`${scope}:${rule.key}`}
          rule={rule}
          scope={scope}
          filter={filterOf(filters, rule)}
          typedFilter={filterOf(askedFilters, rule)}
          onChange={(value) => handleRuleChange(rule, value)}
          onType={(change) => handleRuleType(rule, change)}
          sources={sources}
        />
      ))}
    </FilterGroup>
  ));

  // ─── Active conditions — drives the saved-query summary row ───────────────
  // Each active filter becomes one removable chip. The chips are exactly the
  // conditions persisted by "Save as query", so the row makes the
  // filters → saved-query relationship literal. Derived generically from
  // `rules` + `values` rather than one hand-written check per field.

  type Condition = { key: string; label: string; onClear: () => void };
  const activeConditions: Condition[] = [];

  const seenKeys = new Set<string>();
  for (const rule of rules) {
    if (activeTab !== undefined && !rule.contentTypes.includes(activeTab)) continue;
    if (seenKeys.has(`${scopeOf(rule)}:${rule.key}`)) continue;
    seenKeys.add(`${scopeOf(rule)}:${rule.key}`);
    const scope = scopeOf(rule);
    const filter = filterOf(filters, rule);
    if (filter === undefined || !isFilterActive(filter)) continue;
    const label = conditionLabel(rule, filter);
    if (!label) continue;
    activeConditions.push({
      key: `${scope}:${rule.key}`,
      label,
      onClear: () => handleRuleChange(rule, undefined),
    });
  }

  const conditionCount = activeConditions.length;

  const summaryRow = isActive ? (
    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-border/60 pt-2">
      {conditionCount > 0 ? (
        <>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-text whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-primary-hover" aria-hidden="true" />
            Filtering by {conditionCount} {conditionCount === 1 ? 'condition' : 'conditions'}
          </span>
          <span className="h-3.5 w-px bg-border flex-shrink-0" aria-hidden="true" />
          <ul className="flex flex-wrap items-center gap-1.5 min-w-0" aria-label="Active filters">
            {activeConditions.map((c) => (
              <li key={c.key}>
                <button
                  type="button"
                  onClick={c.onClear}
                  aria-label={`Remove filter: ${c.label}`}
                  className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 pl-2 pr-1.5 py-0.5 text-xs font-medium text-primary-text hover:bg-primary/20 hover:border-primary/60 transition-colors"
                >
                  {c.label}
                  <ChipX />
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <span className="text-xs text-text-muted">Filters active</span>
      )}
      <div className="ml-auto flex items-center gap-3 flex-shrink-0 pl-2">
        {onSaveQuery && (
          <button
            type="button"
            onClick={onSaveQuery}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-xs font-medium border border-primary/40 text-primary-text hover:bg-primary/10 hover:border-primary transition-colors"
          >
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
            Save as query
          </button>
        )}
        <button
          type="button"
          onClick={clearAll}
          className="text-xs text-text-muted hover:text-text-primary transition-colors underline underline-offset-2"
        >
          Clear all
        </button>
      </div>
    </div>
  ) : null;

  return (
    <>
      {/* ── Desktop filter bar (md+) ─────────────────────────────────────────── */}
      <div
        className="hidden md:block bg-surface-panel border-b border-border px-6 py-2.5"
        role="search"
        aria-label="Filter media library"
      >
        {/* Controls: search + year are library-global; each provider source is a
            labeled group so the bar reads as grouped clusters, not a wrapped sea. */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
          {ungroupedRules.map((rule) => ungroupedControl(rule, 'segment'))}
          {desktopSections}
          {filterPicker}
        </div>
        {summaryRow}
      </div>

      {/* ── Mobile full-screen filter modal (< md) ──────────────────────────── */}
      {mobileOpen && (
        <div
          ref={dialogRef}
          className="fixed inset-0 z-50 md:hidden bg-surface-panel flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-labelledby={dialogHeadingId}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-2 min-h-14 border-b border-border flex-shrink-0">
            <h2 id={dialogHeadingId} className="text-base font-semibold text-text-primary">
              Filters
            </h2>
            {isActive && (
              <button
                type="button"
                onClick={clearAll}
                className="min-h-11 px-2 text-xs text-text-muted hover:text-text-primary underline underline-offset-2 transition-colors"
              >
                Clear all
              </button>
            )}
          </div>

          {/* Scrollable body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-6">
            {ungroupedRules.map((rule) =>
              rule.dataType === 'string' && !rule.options ? (
                <div key={rule.key}>{ungroupedControl(rule, 'chips')}</div>
              ) : (
                <div key={rule.key}>
                  <h3 className="text-sm font-semibold text-text-secondary mb-3">{rule.label}</h3>
                  {ungroupedControl(rule, 'chips')}
                </div>
              )
            )}

            {visibleSections.map(([heading, entries]) => (
              <div key={heading}>
                <h3 className="text-sm font-semibold text-text-secondary mb-3">{heading}</h3>
                <div className="space-y-3">
                  {entries.map(({ rule, scope }) => (
                    <RuleControl
                      key={`${scope}:${rule.key}`}
                      rule={rule}
                      scope={scope}
                      filter={filterOf(filters, rule)}
                      typedFilter={filterOf(askedFilters, rule)}
                      onChange={(value) => handleRuleChange(rule, value)}
                      onType={(change) => handleRuleType(rule, change)}
                      sources={sources}
                      variant={
                        rule.dataType === 'boolean' ||
                        rule.dataType === 'string' ||
                        rule.dataType === 'number' ||
                        rule.dataType === 'range'
                          ? 'chips'
                          : 'segment'
                      }
                    />
                  ))}
                </div>
              </div>
            ))}

            {/* Add filter */}
            {filterPicker && <div>{filterPicker}</div>}
          </div>

          {/* Sticky Done footer */}
          <div className="flex-shrink-0 px-4 py-3 border-t border-border">
            <button
              type="button"
              onClick={onMobileClose}
              className="w-full py-3 rounded-sm bg-primary text-on-primary font-semibold text-sm"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
