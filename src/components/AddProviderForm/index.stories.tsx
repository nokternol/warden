import type { ProviderTypeDescriptor } from '@contract/providers';
import type { Story } from '@ladle/react';
import { useState } from 'react';
import AddProviderForm from './index';

/** The offered types as /api/providers/types serves them. */
const offeredTypes: ProviderTypeDescriptor[] = [
  { type: 'PLEX', label: 'Plex', apiPath: '', defaultPort: 32400 },
  {
    type: 'JELLYFIN',
    label: 'Jellyfin',
    apiPath: '',
    defaultPort: 8096,
  },
  {
    type: 'RADARR',
    label: 'Radarr',
    apiPath: '/api/v3',
    defaultPort: 7878,
  },
  {
    type: 'SONARR',
    label: 'Sonarr',
    apiPath: '/api/v3',
    defaultPort: 8989,
  },
  {
    type: 'TAUTULLI',
    label: 'Tautulli',
    apiPath: '',
    defaultPort: 8181,
  },
  { type: 'SEERR', label: 'Seerr', apiPath: '', defaultPort: 5055 },
];

export const OfferedTypes: Story = () => (
  <div className="max-w-3xl p-6">
    <AddProviderForm types={offeredTypes} onSubmit={() => {}} onCancel={() => {}} />
  </div>
);

/** A hosted type the server gives a fixed URL: there is no address to enter. */
export const HostedTypeWithFixedUrl: Story = () => (
  <div className="max-w-3xl p-6">
    <AddProviderForm
      types={[
        {
          type: 'TMDB',
          label: 'TMDB',
          apiPath: '',
          defaultUrl: 'https://api.themoviedb.org/3',
        },
      ]}
      onSubmit={() => {}}
      onCancel={() => {}}
    />
  </div>
);

/** While the served types load: the form says so and Save is disabled. */
export const LoadingTypes: Story = () => (
  <div className="max-w-3xl p-6">
    <AddProviderForm types={undefined} onSubmit={() => {}} onCancel={() => {}} />
  </div>
);

/** No type is offered: the form says so and Save is disabled. */
export const NoTypesOffered: Story = () => (
  <div className="max-w-3xl p-6">
    <AddProviderForm types={[]} onSubmit={() => {}} onCancel={() => {}} />
  </div>
);

/** Fill in the fields and save: the address parts shown below are what the form sends. */
export const SendsTheAddressAsParts: Story = () => {
  const [sent, setSent] = useState<string | null>(null);
  return (
    <div className="max-w-3xl p-6 space-y-3">
      <AddProviderForm
        types={offeredTypes}
        onSubmit={(provider) => setSent(JSON.stringify(provider.address))}
        onCancel={() => {}}
      />
      <p data-testid="sent-address">Sent: {sent ?? '(nothing yet)'}</p>
    </div>
  );
};

/** Saving is refused with a message that says what to fix; it shows in the form. */
export const RefusedAddress: Story = () => (
  <div className="max-w-3xl p-6">
    <AddProviderForm
      types={offeredTypes}
      onSubmit={() =>
        Promise.reject(
          new Error(
            "Enter only the machine's name or IP address, like nas or 192.168.1.10. Use the other fields for the rest."
          )
        )
      }
      onCancel={() => {}}
    />
  </div>
);
