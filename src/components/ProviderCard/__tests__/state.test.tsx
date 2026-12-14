import type { ProviderSummary } from '@app/hooks/useProviderSettings';
import { contract } from '@contract/index';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { provider as buildProvider, providerTypeDescriptor } from '@tests/factories/anyProgram';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { describe, expect, it, vi } from 'vitest';
import ProviderCard from '../index';

const provider: ProviderSummary = buildProvider({
  id: 4,
  type: 'RADARR',
  name: 'Radarr Main',
  url: 'http://radarr.local:7878/api/v3',
  address: { scheme: 'http', machine: 'radarr.local', port: 7878 },
  apiKey: '***',
});

const renderCard = (props: Partial<React.ComponentProps<typeof ProviderCard>> = {}) =>
  render(
    <ProviderCard provider={provider} tasks={[]} onUpdate={vi.fn()} onDelete={vi.fn()} {...props} />
  );

describe('ProviderCard state', () => {
  it('does not claim to be connected before anything has tested it', () => {
    renderCard();
    expect(screen.queryByText('Connected')).not.toBeInTheDocument();
    expect(screen.getByText('Not tested')).toBeInTheDocument();
  });

  it("shows the provider's last stored test result before anything is tested on the page", () => {
    renderCard({
      provider: { ...provider, lastTest: { ok: true, at: '2024-01-02T00:00:00Z', error: null } },
    });
    expect(screen.getByText('Connected')).toBeInTheDocument();
  });

  it('shows a stored failed test as failed', () => {
    renderCard({
      provider: {
        ...provider,
        lastTest: { ok: false, at: '2024-01-02T00:00:00Z', error: 'Radarr rejected the API key' },
      },
    });
    expect(screen.getByText('Connection failed')).toBeInTheDocument();
  });

  it('says Connected once a test with the stored key has passed', async () => {
    let requested = '';
    server.use(
      mockProcedure(contract.providers.test, ({ request }) => {
        requested = new URL(request.url).search;
        return { ok: true };
      })
    );
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: /radarr main/i }));
    await user.click(screen.getByRole('button', { name: 'Test connection' }));
    expect(await screen.findByText('Connected')).toBeInTheDocument();
    expect(requested).toContain('id=4');
  });

  it('tests a saved provider by its id and the parts it was saved with', async () => {
    let query = new URLSearchParams();
    server.use(
      mockProcedure(contract.providers.test, ({ request }) => {
        query = new URL(request.url).searchParams;
        return { ok: true };
      })
    );
    const user = userEvent.setup();
    renderCard({
      typeDescriptor: providerTypeDescriptor({
        type: 'RADARR',
        label: 'Radarr',
        apiPath: '/api/v4',
      }),
    });
    await user.click(screen.getByRole('button', { name: /radarr main/i }));
    await user.click(screen.getByRole('button', { name: 'Test connection' }));
    await screen.findByText('Connected');

    expect(Object.fromEntries(query)).toMatchObject({
      id: '4',
      'address[scheme]': 'http',
      'address[machine]': 'radarr.local',
      'address[port]': '7878',
    });
  });

  it('cannot test a saved address that is not readable as parts, until it is entered again', async () => {
    const user = userEvent.setup();
    renderCard({ provider: { ...provider, url: 'ftp://nas/api/v3', address: null } });
    await user.click(screen.getByRole('button', { name: /radarr main/i }));
    expect(screen.getByRole('button', { name: 'Test connection' })).toBeDisabled();
  });

  it('a failed removal is shown inline and the confirmation stays', async () => {
    const user = userEvent.setup();
    renderCard({ onDelete: vi.fn().mockRejectedValue(new Error('In use')) });
    await user.click(screen.getByRole('button', { name: /radarr main/i }));
    await user.click(screen.getByRole('button', { name: 'Delete provider' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('In use');
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('a failed edit is shown inline and the form stays open', async () => {
    const user = userEvent.setup();
    renderCard({ onUpdate: vi.fn().mockRejectedValue(new Error('Bad URL')) });
    await user.click(screen.getByRole('button', { name: /radarr main/i }));
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bad URL');
    expect(screen.getByLabelText('Name')).toHaveValue('Radarr Main');
  });
});
