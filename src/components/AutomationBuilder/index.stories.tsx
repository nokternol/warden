import type { MediaQueryRecord } from '@app/hooks/useMediaQueries';
import { DataTypes, RuleKeys } from '@contract/schemas';
import type { Story } from '@ladle/react';
import { mediaQueryRecord } from '@tests/factories/anyProgram';
import { SWRConfig } from 'swr';
import AutomationBuilder from './index';

// Each story's providers, tasks and choices come from the mock set named in its `meta`, in
// `tests/mocks/stories.ts`. Ladle's global provider applies the set before the story renders.

const queries = (): MediaQueryRecord[] => [
  mediaQueryRecord({
    id: 1,
    name: 'Old Movies',
    contentType: 'movie',
    filters: [{ ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { max: 2015 } }],
  }),
];

/** The builder as every story renders it. */
function BuilderStory() {
  return (
    <SWRConfig value={{ provider: () => new Map() }}>
      <div className="max-w-2xl p-6">
        <AutomationBuilder
          queries={queries()}
          onSubmit={() => {}}
          onCancel={() => {}}
          isSubmitting={false}
        />
      </div>
    </SWRConfig>
  );
}

export const Populated: Story = () => <BuilderStory />;
Populated.meta = { mocks: 'builderPopulated' };

/**
 * "Delete movie + files" is marked Destructive; choosing it asks nothing more before saving. Its
 * providers and tasks are the `builderDestructiveTask` set in `tests/mocks/stories.ts`.
 */
export const DestructiveTask: Story = () => <BuilderStory />;
DestructiveTask.meta = { mocks: 'builderDestructiveTask' };

export const MultipleInstances: Story = () => <BuilderStory />;
MultipleInstances.meta = { mocks: 'builderMultipleInstances' };

export const ParameterizedTask: Story = () => <BuilderStory />;
ParameterizedTask.meta = { mocks: 'builderParameterizedTask' };

export const Empty: Story = () => <BuilderStory />;
Empty.meta = { mocks: 'builderEmpty' };

export const CollectionTask: Story = () => <BuilderStory />;
CollectionTask.meta = { mocks: 'builderCollectionTask' };

export const NoCollections: Story = () => <BuilderStory />;
NoCollections.meta = { mocks: 'builderNoCollections' };

export const CollectionsNotReadYet: Story = () => <BuilderStory />;
CollectionsNotReadYet.meta = { mocks: 'builderCollectionsNotReadYet' };

export const CollectionsFailedToRefresh: Story = () => <BuilderStory />;
CollectionsFailedToRefresh.meta = { mocks: 'builderCollectionsFailedToRefresh' };
