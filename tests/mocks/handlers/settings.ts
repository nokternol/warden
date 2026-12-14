import { contract } from '@contract/index';
import type {
  ProviderAddress,
  ProviderDraft,
  ProviderPatch,
  ProviderTypeDescriptor,
} from '@contract/providers';
import type { ProviderSummary } from '@contract/schemas';
import { provider, providerTypeDescriptor } from '@tests/factories/anyProgram';
import { mockProcedure } from '../contract';

const mockProviders: ProviderSummary[] = [
  provider({
    id: 1,
    type: 'RADARR',
    name: 'Radarr Main',
    url: 'http://localhost:7878/api/v3',
    apiKey: '***',
  }),
];

const mockProviderTypes: ProviderTypeDescriptor[] = [
  providerTypeDescriptor({ type: 'PLEX', label: 'Plex' }),
  providerTypeDescriptor({ type: 'JELLYFIN', label: 'Jellyfin' }),
  providerTypeDescriptor({ type: 'RADARR', label: 'Radarr', apiPath: '/api/v3' }),
  providerTypeDescriptor({ type: 'SONARR', label: 'Sonarr', apiPath: '/api/v3' }),
  providerTypeDescriptor({ type: 'TAUTULLI', label: 'Tautulli' }),
  providerTypeDescriptor({ type: 'SEERR', label: 'Seerr' }),
];

export const settingsHandlers = [
  mockProcedure(contract.providers.types, () => mockProviderTypes),
  mockProcedure(contract.providers.list, () => mockProviders),

  mockProcedure(contract.providers.create, async ({ request }) => {
    const body = (await request.json()) as ProviderDraft;
    const sent = body.address;
    const parts: ProviderAddress | undefined = sent && {
      scheme: sent.scheme,
      machine: sent.machine,
      ...(sent.port === undefined ? {} : { port: Number(sent.port) }),
      ...(sent.urlBase === undefined ? {} : { urlBase: sent.urlBase }),
    };
    return provider({
      id: 2,
      type: body.type,
      name: body.name,
      url: parts
        ? `${parts.scheme}://${parts.machine}${parts.port === undefined ? '' : `:${parts.port}`}${parts.urlBase ?? ''}`
        : '',
      address: parts ?? null,
      apiKey: body.apiKey ? '***' : null,
      isActive: body.isActive ?? true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }),

  mockProcedure(contract.providers.update, async ({ params, request }) => {
    const body = (await request.json()) as ProviderPatch;
    return {
      ...mockProviders[0],
      ...body,
      address: mockProviders[0].address,
      id: Number(params.id),
      settings: body.settings ?? mockProviders[0].settings,
      apiKey: '***' as const,
    };
  }),

  mockProcedure(contract.providers.delete, () => null),

  mockProcedure(contract.providers.test, () => ({ ok: true })),
];
