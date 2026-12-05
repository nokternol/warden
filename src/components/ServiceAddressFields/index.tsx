import type { ProviderAddress } from '@contract/providers';

/** Address parts as sent: the port is the text the owner entered, which the server reads. */
export type ServiceAddressInput = Omit<ProviderAddress, 'port'> & { port?: string | number };

/** The address fields as the owner has them on screen: every part is text. */
export interface ServiceAddressFieldValues {
  scheme: ProviderAddress['scheme'];
  machine: string;
  port: string;
  urlBase: string;
}

const LABEL = 'block text-sm font-medium text-text-secondary mb-1';

/** The fields for a type whose service address the owner enters, with its default port filled in. */
export function emptyAddressFields(defaultPort?: number): ServiceAddressFieldValues {
  return {
    scheme: 'http',
    machine: '',
    port: defaultPort === undefined ? '' : String(defaultPort),
    urlBase: '',
  };
}

/** The fields filled from a saved provider's address parts. */
export function addressFieldsOf(address: ProviderAddress): ServiceAddressFieldValues {
  return {
    scheme: address.scheme,
    machine: address.machine,
    port: address.port === undefined ? '' : String(address.port),
    urlBase: address.urlBase ?? '',
  };
}

/**
 * The address parts to send for the fields, leaving an empty port and an empty URL base out. The
 * server checks each part and builds the address.
 */
export function addressParts(fields: ServiceAddressFieldValues): ServiceAddressInput {
  const port = fields.port.trim();
  const urlBase = fields.urlBase.trim();
  return {
    scheme: fields.scheme,
    machine: fields.machine,
    ...(port === '' ? {} : { port }),
    ...(urlBase === '' ? {} : { urlBase }),
  };
}

/**
 * Scheme, machine, port and URL base of a service the owner enters the address of. Holds nothing:
 * the owner of the fields passes their values and hears of each change. `idPrefix` keeps the
 * fields' ids unique where several forms are on one page.
 */
export default function ServiceAddressFields({
  idPrefix,
  values,
  onChange,
}: {
  idPrefix: string;
  values: ServiceAddressFieldValues;
  onChange: (values: ServiceAddressFieldValues) => void;
}) {
  const set = <K extends keyof ServiceAddressFieldValues>(
    key: K,
    value: ServiceAddressFieldValues[K]
  ) => onChange({ ...values, [key]: value });

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-[6rem_minmax(0,1fr)_7rem]">
      <div>
        <label htmlFor={`${idPrefix}-scheme`} className={LABEL}>
          Scheme
        </label>
        <select
          id={`${idPrefix}-scheme`}
          value={values.scheme}
          onChange={(e) => set('scheme', e.target.value === 'https' ? 'https' : 'http')}
          className="field"
        >
          <option value="http">http</option>
          <option value="https">https</option>
        </select>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-machine`} className={LABEL}>
          Machine
        </label>
        <input
          id={`${idPrefix}-machine`}
          type="text"
          value={values.machine}
          onChange={(e) => set('machine', e.target.value)}
          placeholder="nas or 192.168.1.10"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="field"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-port`} className={LABEL}>
          Port
        </label>
        <input
          id={`${idPrefix}-port`}
          type="text"
          inputMode="numeric"
          value={values.port}
          onChange={(e) => set('port', e.target.value)}
          placeholder="none"
          autoComplete="off"
          className="field"
        />
      </div>
      <div className="sm:col-span-3">
        <label htmlFor={`${idPrefix}-urlbase`} className={LABEL}>
          URL base <span className="font-normal text-text-muted">(optional)</span>
        </label>
        <input
          id={`${idPrefix}-urlbase`}
          type="text"
          value={values.urlBase}
          onChange={(e) => set('urlBase', e.target.value)}
          aria-describedby={`${idPrefix}-urlbase-help`}
          placeholder="/path"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="field"
        />
        <p id={`${idPrefix}-urlbase-help`} className="mt-1 text-xs text-text-muted">
          Only for a service with its own URL Base set, for example behind a web proxy.
        </p>
      </div>
    </div>
  );
}
