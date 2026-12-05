import type { ProviderSummary } from '@app/hooks/useProviderSettings';
import type { ProviderTaskDescriptor } from '@app/hooks/useProviderTasks';
import type { ProviderTypeDescriptor } from '@contract/providers';
import type { Story } from '@ladle/react';
import { useEffect, useRef, useState } from 'react';
import ProviderCard from './index';

const provider: ProviderSummary = {
  id: 1,
  type: 'RADARR',
  name: 'Radarr Main',
  url: 'http://localhost:7878/api/v3',
  address: { scheme: 'http', machine: 'localhost', port: 7878 },
  apiKey: '***',
  settings: null,
  isActive: true,
  lastTest: null,
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
};

const radarrType: ProviderTypeDescriptor = {
  type: 'RADARR',
  label: 'Radarr',
  apiPath: '/api/v3',
};

const seerrType: ProviderTypeDescriptor = {
  type: 'SEERR',
  label: 'Seerr',
  apiPath: '',
};

const tasks: ProviderTaskDescriptor[] = [
  { id: 'unmonitorMovie', label: 'Unmonitor movie', destructive: false, enabled: true },
  { id: 'triggerSearch', label: 'Trigger download search', destructive: false, enabled: false },
  { id: 'deleteMovieWithFiles', label: 'Delete movie + files', destructive: true, enabled: false },
];

const noop = () => Promise.resolve(undefined);

/** Opens the card on mount so the task surface is visible without interaction. */
function Expanded({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector('button')?.click();
  }, []);
  return <div ref={ref}>{children}</div>;
}

export const Collapsed: Story = () => (
  <div className="max-w-3xl p-6">
    <ProviderCard
      provider={provider}
      typeDescriptor={radarrType}
      tasks={tasks}
      onUpdate={noop}
      onDelete={() => {}}
    />
  </div>
);

/** After a reload: the last stored test of the saved settings failed. */
export const LastTestFailed: Story = () => (
  <div className="max-w-3xl p-6">
    <ProviderCard
      provider={{
        ...provider,
        lastTest: { ok: false, at: '2024-01-02T00:00:00Z', error: 'Radarr rejected the API key' },
      }}
      typeDescriptor={radarrType}
      tasks={tasks}
      onUpdate={noop}
      onDelete={() => {}}
    />
  </div>
);

export const ExpandedWithTasks: Story = () => (
  <div className="max-w-3xl p-6">
    <Expanded>
      <ProviderCard
        provider={provider}
        typeDescriptor={radarrType}
        tasks={tasks}
        onUpdate={noop}
        onDelete={() => {}}
      />
    </Expanded>
  </div>
);

export const ExpandedNoTasks: Story = () => (
  <div className="max-w-3xl p-6">
    <Expanded>
      <ProviderCard
        provider={{
          ...provider,
          type: 'SEERR',
          name: 'Seerr',
          url: 'http://localhost:5055',
        }}
        typeDescriptor={seerrType}
        tasks={[]}
        onUpdate={noop}
        onDelete={() => {}}
      />
    </Expanded>
  </div>
);

/** Opens the card on mount and starts editing it. */
function Editing({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector('button')?.click();
    queueMicrotask(() => {
      const buttons = Array.from(ref.current?.querySelectorAll('button') ?? []);
      buttons.find((button) => button.textContent === 'Edit')?.click();
    });
  }, []);
  return <div ref={ref}>{children}</div>;
}

/** The edit form, filled from the saved address: https, no port, a URL base. */
export const EditingTheAddress: Story = () => (
  <div className="max-w-3xl p-6">
    <Editing>
      <ProviderCard
        provider={{
          ...provider,
          url: 'https://media.example.com/radarr/api/v3',
          address: { scheme: 'https', machine: 'media.example.com', urlBase: '/radarr' },
        }}
        typeDescriptor={radarrType}
        tasks={[]}
        onUpdate={noop}
        onDelete={() => {}}
      />
    </Editing>
  </div>
);

/** A saved address that can't be read back as parts: it shows above empty fields to enter it again. */
export const EditingAnAddressThatCannotBeRead: Story = () => (
  <div className="max-w-3xl p-6">
    <Editing>
      <ProviderCard
        provider={{ ...provider, url: 'ftp://nas/api/v3', address: null }}
        typeDescriptor={radarrType}
        tasks={[]}
        onUpdate={noop}
        onDelete={() => {}}
      />
    </Editing>
  </div>
);

/** A hosted type has no address to edit. */
export const EditingAHostedType: Story = () => (
  <div className="max-w-3xl p-6">
    <Editing>
      <ProviderCard
        provider={{
          ...provider,
          type: 'TMDB',
          name: 'TMDB',
          url: 'https://api.themoviedb.org/3',
          address: null,
        }}
        typeDescriptor={{
          type: 'TMDB',
          label: 'TMDB',
          apiPath: '',
          defaultUrl: 'https://api.themoviedb.org/3',
        }}
        tasks={[]}
        onUpdate={noop}
        onDelete={() => {}}
      />
    </Editing>
  </div>
);

/** Change a part and save: the address parts shown below are what was sent. */
export const SendsTheEditedAddressAsParts: Story = () => {
  const [sent, setSent] = useState<string | null>(null);
  return (
    <div className="max-w-3xl p-6 space-y-3">
      <Editing>
        <ProviderCard
          provider={provider}
          typeDescriptor={radarrType}
          tasks={[]}
          onUpdate={(patch) => {
            setSent(JSON.stringify(patch.address));
            return Promise.resolve(undefined);
          }}
          onDelete={() => {}}
        />
      </Editing>
      <p data-testid="sent-address">Sent: {sent ?? '(nothing yet)'}</p>
    </div>
  );
};
