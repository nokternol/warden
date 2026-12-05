import Button from '@app/components/Button';
import type { TestStatus } from '@app/components/ConnectionTestIcon';
import { ConnectionTestResult } from '@app/components/ConnectionTestIcon/result';
import ServiceAddressFields, {
  type ServiceAddressFieldValues,
  type ServiceAddressInput,
  addressParts,
  emptyAddressFields,
} from '@app/components/ServiceAddressFields';
import type { CreateProviderParams } from '@app/hooks/useProviderSettings';
import { descriptorFor } from '@app/hooks/useProviderTypes';
import { api } from '@app/lib/api/client';
import type { ProviderType, ProviderTypeDescriptor } from '@contract/providers';
import { ProviderTypeSchema } from '@contract/schemas';
import { useRef, useState } from 'react';

/** The address parts to send for a type whose address the owner enters; none for a hosted type. */
function addressOf(type: ProviderTypeDescriptor, fields: ServiceAddressFieldValues) {
  return type.defaultUrl === undefined ? addressParts(fields) : undefined;
}

const LABEL = 'block text-sm font-medium text-text-secondary mb-1';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AddFormState {
  /** The type the user picked; absent until they pick one. */
  type?: ProviderType;
  name: string;
  /** What the owner has entered; absent until they touch an address field. */
  address?: ServiceAddressFieldValues;
  apiKey: string;
  userId: string;
}

// ─── AddProviderForm ──────────────────────────────────────────────────────────

export default function AddProviderForm({
  types: servedTypes,
  onSubmit,
  onCancel,
}: {
  /** The served provider types; absent while they load. */
  types: ProviderTypeDescriptor[] | undefined;
  /** Rejects when the save fails; the form then stays as it is and says why. */
  onSubmit: (params: CreateProviderParams) => unknown;
  onCancel: () => void;
}) {
  const types = servedTypes ?? [];
  const [form, setForm] = useState<AddFormState>({
    name: '',
    apiKey: '',
    userId: '',
  });
  const [testStatus, setTestStatus] = useState<TestStatus>('idle');
  const [testError, setTestError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const testAbortRef = useRef<AbortController | null>(null);

  const runTest = async (
    type: ProviderType,
    address: ServiceAddressInput | undefined,
    apiKey: string
  ) => {
    testAbortRef.current?.abort();
    const ac = new AbortController();
    testAbortRef.current = ac;
    setTestStatus('loading');
    setTestError(undefined);
    try {
      const result = await api.providers.test(
        { type, address, apiKey: apiKey || undefined },
        { signal: ac.signal }
      );
      if (result.ok) {
        setTestStatus('pass');
      } else {
        setTestStatus('fail');
        setTestError(result.error ?? 'Connection failed');
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setTestStatus('fail');
      setTestError(err instanceof Error ? err.message : 'Connection failed');
    }
  };

  const chosen = form.type ? descriptorFor(types, form.type) : types[0];
  const addressFields = form.address ?? emptyAddressFields(chosen?.defaultPort);
  const missingKey = Boolean(chosen?.apiKeyRequired) && form.apiKey.length === 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosen || missingKey) return;
    const settings =
      chosen.type === 'JELLYFIN' && form.userId ? { userId: form.userId } : undefined;

    setSaving(true);
    setSaveError(null);
    try {
      await onSubmit({
        type: chosen.type,
        name: form.name,
        ...(chosen.defaultUrl === undefined && { address: addressParts(addressFields) }),
        apiKey: form.apiKey || undefined,
        settings,
      });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Couldn't add the provider.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(e);
      }}
      className="p-4 border border-border rounded-lg bg-surface-panel space-y-4"
    >
      <h2 className="text-sm font-semibold text-text-primary">Add provider</h2>
      {servedTypes === undefined && (
        <p className="text-xs text-text-muted">Loading provider types…</p>
      )}
      {servedTypes?.length === 0 && (
        <p className="text-xs text-text-muted">No provider types are available to add.</p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="add-type" className={LABEL}>
            Type
          </label>
          <select
            id="add-type"
            value={chosen?.type}
            onChange={(e) => {
              const newType = ProviderTypeSchema.parse(e.target.value);
              const { defaultPort } = descriptorFor(types, newType) ?? {};
              const oldDefault = emptyAddressFields(chosen?.defaultPort).port;
              setForm((f) => ({
                ...f,
                type: newType,
                // A port still at the old type's default follows the new type; one the owner typed
                // or cleared stays.
                address: f.address && {
                  ...f.address,
                  port:
                    f.address.port === oldDefault
                      ? emptyAddressFields(defaultPort).port
                      : f.address.port,
                },
              }));
              setTestStatus('idle');
              setTestError(undefined);
            }}
            className="field"
          >
            {types.map((t) => (
              <option key={t.type} value={t.type}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="add-name" className={LABEL}>
            Name
          </label>
          <input
            id="add-name"
            type="text"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder={chosen ? `My ${chosen.label}` : undefined}
            className="field"
            required
          />
        </div>
        {chosen?.defaultUrl === undefined && (
          <div className="sm:col-span-2">
            <ServiceAddressFields
              idPrefix="add"
              values={addressFields}
              onChange={(address) => {
                setForm((f) => ({ ...f, address }));
                setTestStatus('idle');
              }}
            />
          </div>
        )}
        <div>
          <label htmlFor="add-apikey" className={LABEL}>
            API key{chosen && !chosen.apiKeyRequired && ' (optional)'}
          </label>
          <input
            id="add-apikey"
            type="password"
            value={form.apiKey}
            onChange={(e) => {
              setForm((f) => ({ ...f, apiKey: e.target.value }));
              setTestStatus('idle');
            }}
            autoComplete="off"
            required={chosen?.apiKeyRequired}
            className="field"
          />
        </div>
        {chosen?.type === 'JELLYFIN' && (
          <div>
            <label htmlFor="add-userid" className={LABEL}>
              User ID
            </label>
            <input
              id="add-userid"
              type="text"
              value={form.userId}
              onChange={(e) => setForm((f) => ({ ...f, userId: e.target.value }))}
              placeholder="Jellyfin user ID"
              className="field"
            />
          </div>
        )}
      </div>

      <ConnectionTestResult status={testStatus} error={testError} />
      {saveError && (
        <p role="alert" className="text-sm text-danger-text">
          {saveError}
        </p>
      )}

      <div className="flex flex-wrap gap-2 justify-end">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!chosen || testStatus === 'loading'}
          onClick={() => {
            if (chosen) void runTest(chosen.type, addressOf(chosen, addressFields), form.apiKey);
          }}
        >
          Test connection
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={!chosen || missingKey || saving}
        >
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  );
}
