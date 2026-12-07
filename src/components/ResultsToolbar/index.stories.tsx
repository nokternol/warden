import type { CardDensity } from '@app/hooks/useCardDensity';
import { SORT_DEFAULT, type Sort } from '@contract/media';
import type { ContentType } from '@contract/schemas';
import type { Story } from '@ladle/react';
import { useState } from 'react';
import { ResultsToolbar } from './index';

function Toolbar({
  initialSort = SORT_DEFAULT,
  tab = 'movie',
  isLoading = false,
  failed = false,
}: {
  initialSort?: Sort;
  tab?: ContentType;
  isLoading?: boolean;
  failed?: boolean;
}) {
  const [sort, setSort] = useState<Sort>(initialSort);
  const [density, setDensity] = useState<CardDensity>('normal');
  return (
    <ResultsToolbar
      sort={sort}
      onSortChange={setSort}
      count={1482}
      tab={tab}
      isLoading={isLoading}
      failed={failed}
      density={density}
      onDensityChange={setDensity}
    />
  );
}

export const DefaultOrder: Story = () => <Toolbar />;

/** A sort other than the default is drawn in the accent colour. */
export const NewestFirst: Story = () => <Toolbar initialSort="year_desc" />;

export const Series: Story = () => <Toolbar tab="series" />;

export const CountLoading: Story = () => <Toolbar isLoading />;

/** When the results failed to load the count is left out. */
export const CountFailed: Story = () => <Toolbar failed />;

export default { title: 'ResultsToolbar' };
