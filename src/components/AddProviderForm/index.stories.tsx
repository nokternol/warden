import type { Story } from '@ladle/react';
import { providerTypeDescriptor } from '@tests/factories/anyProgram';
import { useState } from 'react';
import AddProviderForm from './index';

/** The offered types as /api/providers/types serves them. */
const offeredTypes = () => [
  providerTypeDescriptor({ type: 'PLEX', label: 'Plex', defaultPort: 32400 }),
  providerTypeDescriptor({ type: 'JELLYFIN', label: 'Jellyfin', defaultPort: 8096 }),
  providerTypeDescriptor({
    type: 'RADARR',
    label: 'Radarr',
    apiPath: '/api/v3',
    defaultPort: 7878,
  }),
  providerTypeDescriptor({
    type: 'SONARR',
    label: 'Sonarr',
    apiPath: '/api/v3',
    defaultPort: 8989,
  }),
  providerTypeDescriptor({ type: 'TAUTULLI', label: 'Tautulli', defaultPort: 8181 }),
  providerTypeDescriptor({ type: 'SEERR', label: 'Seerr', defaultPort: 5055 }),
];

export const OfferedTypes: Story = () => (
  <div className="max-w-3xl p-6">
    <AddProviderForm types={offeredTypes()} onSubmit={() => {}} onCancel={() => {}} />
  </div>
);

/** A hosted type the server gives a fixed URL: there is no address to enter. */
export const HostedTypeWithFixedUrl: Story = () => (
  <div className="max-w-3xl p-6">
    <AddProviderForm
      types={[
        providerTypeDescriptor({
          type: 'TMDB',
          label: 'TMDB',
          defaultUrl: 'https://api.themoviedb.org/3',
        }),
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
        types={offeredTypes()}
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
      types={offeredTypes()}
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
