import type { Story } from '@ladle/react';
import { useState } from 'react';
import ServiceAddressFields, {
  type ServiceAddressFieldValues,
  addressParts,
  emptyAddressFields,
} from './index';

/** The fields as an add form shows them: http, no machine, the type's default port. */
export const AddressFieldsFilledWithDefaultPort: Story = () => {
  const [values, setValues] = useState(emptyAddressFields(7878));
  return (
    <div className="max-w-3xl p-6 space-y-3">
      <ServiceAddressFields idPrefix="story" values={values} onChange={setValues} />
      <pre className="text-xs text-text-muted">{JSON.stringify(addressParts(values))}</pre>
    </div>
  );
};

/** A service behind a web proxy: https, no port, a URL base. */
export const BehindAProxy: Story = () => {
  const [values, setValues] = useState<ServiceAddressFieldValues>({
    scheme: 'https',
    machine: 'media.example.com',
    port: '',
    urlBase: '/radarr',
  });
  return (
    <div className="max-w-3xl p-6">
      <ServiceAddressFields idPrefix="story" values={values} onChange={setValues} />
    </div>
  );
};
