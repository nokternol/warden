import type { MediaQueryRecord } from '@app/hooks/useMediaQueries';
import {
  describeFinding,
  type FindingDescription,
  type ReadinessFinding,
} from '@contract/readiness';
import { DataTypes, RuleKeys } from '@contract/schemas';
import type { Story } from '@ladle/react';
import { mediaQueryRecord, readinessFinding } from '@tests/factories/anyProgram';
import QueryRow from './index';

const query = (): MediaQueryRecord =>
  mediaQueryRecord({
    id: 1,
    name: 'Stale Movies',
    contentType: 'movie',
    filters: [{ ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { max: 2020 } }],
    createdAt: '2026-01-15T00:00:00Z',
  });

const noop = () => {};

const Panel = ({ children }: { children: React.ReactNode }) => (
  <div className="p-6 max-w-3xl">
    <div className="rounded-lg border border-border bg-surface-panel">{children}</div>
  </div>
);

export const Healthy: Story = () => (
  <Panel>
    <QueryRow query={query()} onLoad={noop} onDelete={noop} />
  </Panel>
);

const finding = (description: FindingDescription): ReadinessFinding =>
  readinessFinding({
    id: JSON.stringify(description),
    kind: description.kind,
    providerIds: [],
    ...describeFinding(description),
  });

export const Broken: Story = () => (
  <Panel>
    <QueryRow
      query={{
        ...query(),
        health: {
          findings: [
            finding({
              kind: 'no-provider',
              ruleLabel: 'Watched',
              supplierLabels: ['Tautulli', 'Plex', 'Jellyfin'],
              offered: true,
            }),
          ],
          queryList: 'broken',
        },
      }}
      onLoad={noop}
      onDelete={noop}
    />
  </Panel>
);

export const FilterNoLongerOffered: Story = () => (
  <Panel>
    <QueryRow
      query={{
        ...query(),
        filters: [
          { ruleKey: RuleKeys.certification, dataType: DataTypes['string-list'], value: ['PG'] },
        ],
      }}
      onLoad={noop}
      onDelete={noop}
    />
  </Panel>
);

export const NamesHoldingCommas: Story = () => (
  <Panel>
    <QueryRow
      query={{
        ...query(),
        filters: [
          {
            ruleKey: RuleKeys.collectionName,
            dataType: DataTypes['string-list'],
            value: ['Crouching Tiger, Hidden Dragon Collection', 'Star Wars Collection'],
          },
        ],
      }}
      onLoad={noop}
      onDelete={noop}
    />
  </Panel>
);
NamesHoldingCommas.meta = { mocks: 'collectionRules' };
