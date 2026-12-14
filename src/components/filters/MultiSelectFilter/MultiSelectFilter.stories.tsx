import type { Story } from '@ladle/react';
import { useState } from 'react';
import { MultiSelectFilter, type MultiSelectOption } from './index';

// ─── Controlled wrapper ───────────────────────────────────────────────────────

function Controlled<T extends string | number>({
  label,
  options,
  initial = [],
}: {
  label: string;
  options: MultiSelectOption<T>[];
  initial?: T[];
}) {
  const [selected, setSelected] = useState<T[]>(initial);
  return (
    <div className="space-y-3">
      <MultiSelectFilter
        label={label}
        options={options}
        selected={selected}
        onChange={setSelected}
      />
      <p className="text-xs text-text-muted font-mono">
        selected: <span className="text-text-secondary">{JSON.stringify(selected)}</span>
      </p>
    </div>
  );
}

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const GENRES = ['Action', 'Comedy', 'Crime', 'Drama', 'Horror', 'Sci-Fi', 'Thriller'].map((g) => ({
  value: g,
  label: g,
}));

const MANY = Array.from({ length: 40 }, (_, i) => ({
  value: `Release group ${i + 1}`,
  label: `Release group ${i + 1}`,
}));

const TAGS_ONE_INSTANCE = [
  { value: 1, label: '4K' },
  { value: 2, label: 'Remux' },
  { value: 3, label: 'Kids' },
];

const TAGS_TWO_INSTANCES = [
  { value: 10, label: '4K', group: 'Radarr 4K' },
  { value: 11, label: 'Remux', group: 'Radarr 4K' },
  { value: 12, label: 'HDR', group: 'Radarr 4K' },
  { value: 20, label: 'Kids', group: 'Radarr Standard' },
  { value: 21, label: 'Anime', group: 'Radarr Standard' },
];

const TAGS_FOUR_INSTANCES = ['Radarr 4K', 'Radarr Standard', 'Radarr Kids', 'Radarr Anime'].flatMap(
  (group, g) =>
    ['4K', 'Remux', 'HDR', 'Kids'].map((label, i) => ({
      value: g * 10 + i,
      label,
      group,
    }))
);

// ─── Stories ──────────────────────────────────────────────────────────────────

export const Default: Story = () => (
  <div className="bg-surface-bg p-8 min-h-80">
    <Controlled label="Genres" options={GENRES} />
  </div>
);

export const WithSelection: Story = () => (
  <div className="bg-surface-bg p-8 min-h-80">
    <Controlled label="Genres" options={GENRES} initial={['Drama', 'Sci-Fi']} />
  </div>
);

export const NumericIds: Story = () => (
  <div className="bg-surface-bg p-8 min-h-64">
    <Controlled label="Movie Tags" options={TAGS_ONE_INSTANCE} initial={[2]} />
  </div>
);

/** Several instances: options sit under their instance heading, and a selection
 *  may reach into several instances. */
export const GroupedByInstance: Story = () => (
  <div className="bg-surface-bg p-8 min-h-96">
    <Controlled label="Movie Tags" options={TAGS_TWO_INSTANCES} initial={[10, 20]} />
  </div>
);

/** A grouped list long enough to scroll: "Clear selection" stay pinned below it. */
export const GroupedScrollingFooter: Story = () => (
  <div className="bg-surface-bg p-8 min-h-96">
    <Controlled label="Movie Tags" options={TAGS_FOUR_INSTANCES} initial={[0, 10]} />
  </div>
);

export const ScrollingList: Story = () => (
  <div className="bg-surface-bg p-8 min-h-96">
    <Controlled label="Release Group" options={MANY} initial={['Release group 3']} />
  </div>
);

export const OnFilterBarPanel: Story = () => (
  <div className="bg-surface-panel border-b border-border px-6 py-2 min-h-80">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Controlled label="Genres" options={GENRES} initial={['Crime']} />
      <Controlled label="Movie Tags" options={TAGS_TWO_INSTANCES} />
    </div>
  </div>
);

/** The library held no values for the rule at its last refresh: the control still shows, and its
 *  menu says so. */
export const NoOptions: Story = () => (
  <div className="bg-surface-bg p-8 min-h-96">
    <Controlled label="Release Group" options={[]} />
  </div>
);

/** Chosen tags the instances no longer list: one under its instance, one from an instance that lists
 *  nothing, under a heading that names no instance. Two instances share a name and stay apart. */
export const UnlistedChoices: Story = () => (
  <div className="bg-surface-bg p-8 min-h-96">
    <Controlled
      label="Movie Tags"
      options={[
        { value: 10, label: '4K', group: 'Radarr', groupKey: '1' },
        { value: 11, label: 'Remux', group: 'Radarr', groupKey: '1' },
        { value: 12, label: '17', group: 'Radarr', groupKey: '1', unlisted: true },
        { value: 20, label: 'Kids', group: 'Radarr', groupKey: '2' },
        {
          value: 30,
          label: '9',
          group: 'Other instances',
          groupKey: 'Other instances',
          unlisted: true,
        },
      ]}
      initial={[10, 12, 30]}
    />
  </div>
);
