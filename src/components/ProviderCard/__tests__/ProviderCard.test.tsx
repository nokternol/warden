import type { ProviderSummary } from '@app/hooks/useProviderSettings';
import { contract } from '@contract/index';
import type { ProviderTypeDescriptor } from '@contract/providers';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { provider, providerTask, providerTypeDescriptor } from '@tests/factories/anyProgram';
import { mockProcedure } from '@tests/mocks/contract';
import { server } from '@tests/mocks/server';
import { describe, expect, it, vi } from 'vitest';
import ProviderCard from '../index';

const mockProvider: ProviderSummary = provider({
  id: 1,
  type: 'RADARR',
  name: 'Radarr Main',
  url: 'http://localhost:7878/api/v3',
  address: { scheme: 'http', machine: 'localhost', port: 7878 },
  apiKey: '***',
});

const radarrType: ProviderTypeDescriptor = providerTypeDescriptor({
  type: 'RADARR',
  label: 'Radarr',
  apiPath: '/api/v3',
});

describe('ProviderCard', () => {
  it("shows its type's served label and no filter line, collapsed or expanded", async () => {
    const user = userEvent.setup();
    render(
      <ProviderCard
        provider={mockProvider}
        typeDescriptor={radarrType}
        tasks={[]}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    expect(screen.queryByText('Radarr')).toBeInTheDocument();
    expect(screen.queryByText(/^Filter/)).not.toBeInTheDocument();

    await user.click(screen.getByText('Radarr Main'));

    expect(screen.queryByText(/^Filter/)).not.toBeInTheDocument();
  });

  it('renders the provider name', () => {
    render(
      <ProviderCard provider={mockProvider} tasks={[]} onUpdate={vi.fn()} onDelete={vi.fn()} />
    );
    expect(screen.getByText('Radarr Main')).toBeInTheDocument();
  });

  it('is collapsed by default (no connection details visible)', () => {
    render(
      <ProviderCard provider={mockProvider} tasks={[]} onUpdate={vi.fn()} onDelete={vi.fn()} />
    );
    expect(screen.queryByText('API key configured')).not.toBeInTheDocument();
  });

  it('expands to show connection details when header is clicked', async () => {
    const user = userEvent.setup();
    render(
      <ProviderCard provider={mockProvider} tasks={[]} onUpdate={vi.fn()} onDelete={vi.fn()} />
    );
    await user.click(screen.getByRole('button', { name: /radarr main/i }));
    expect(screen.getByText('API key configured')).toBeInTheDocument();
  });

  it('reflects the server enabled flag per task — disabled by default', async () => {
    const user = userEvent.setup();
    render(
      <ProviderCard
        provider={mockProvider}
        tasks={[
          providerTask({ id: 'unmonitorMovie', label: 'Unmonitor movie' }),
          providerTask({
            id: 'deleteMovieWithFiles',
            label: 'Delete movie + files',
            destructive: true,
            enabled: false,
          }),
        ]}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    await user.click(screen.getByRole('button', { name: /radarr main/i }));

    // Enabled task offers "Disable"; disabled task offers "Enable".
    expect(screen.getByRole('switch', { name: /disable "unmonitor movie"/i })).toBeChecked();
    expect(
      screen.getByRole('switch', { name: /enable "delete movie \+ files"/i })
    ).not.toBeChecked();
  });

  it('persists an enablement change via onUpdate', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn().mockResolvedValue({});
    render(
      <ProviderCard
        provider={mockProvider}
        tasks={[providerTask({ id: 'unmonitorMovie', label: 'Unmonitor movie', enabled: false })]}
        onUpdate={onUpdate}
        onDelete={vi.fn()}
      />
    );
    await user.click(screen.getByRole('button', { name: /radarr main/i }));
    await user.click(screen.getByRole('switch', { name: /enable "unmonitor movie"/i }));

    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({ enabledTasks: ['unmonitorMovie'] }),
      })
    );
  });

  it('rolls back and surfaces an error when persisting a toggle fails', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn().mockRejectedValue(new Error('network'));
    render(
      <ProviderCard
        provider={mockProvider}
        tasks={[providerTask({ id: 'unmonitorMovie', label: 'Unmonitor movie', enabled: false })]}
        onUpdate={onUpdate}
        onDelete={vi.fn()}
      />
    );
    await user.click(screen.getByRole('button', { name: /radarr main/i }));
    await user.click(screen.getByRole('switch', { name: /enable "unmonitor movie"/i }));

    expect(await screen.findByText(/failed to save/i)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /enable "unmonitor movie"/i })).not.toBeChecked();
  });

  it('renders no Available tasks section for a provider with no tasks', async () => {
    const user = userEvent.setup();
    render(
      <ProviderCard provider={mockProvider} tasks={[]} onUpdate={vi.fn()} onDelete={vi.fn()} />
    );
    await user.click(screen.getByRole('button', { name: /radarr main/i }));
    expect(screen.queryByText('Available tasks')).not.toBeInTheDocument();
  });

  it('marks a destructive task with a warning', async () => {
    const user = userEvent.setup();
    render(
      <ProviderCard
        provider={mockProvider}
        tasks={[
          {
            id: 'deleteMovieWithFiles',
            label: 'Delete movie + files',
            destructive: true,
            enabled: false,
          },
        ]}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    await user.click(screen.getByRole('button', { name: /radarr main/i }));
    expect(screen.getByLabelText('Destructive action')).toBeInTheDocument();
  });

  describe('the edit form', () => {
    const edit = async (
      provider: ProviderSummary,
      typeDescriptor: ProviderTypeDescriptor | undefined,
      onUpdate = vi.fn().mockResolvedValue(undefined)
    ) => {
      const user = userEvent.setup();
      render(
        <ProviderCard
          provider={provider}
          typeDescriptor={typeDescriptor}
          tasks={[]}
          onUpdate={onUpdate}
          onDelete={vi.fn()}
        />
      );
      await user.click(screen.getByRole('button', { name: /radarr main|tmdb/i }));
      await user.click(screen.getByRole('button', { name: /^edit$/i }));
      return { user, onUpdate };
    };

    it("shows the saved provider's scheme, machine, port and URL base", async () => {
      await edit(
        {
          ...mockProvider,
          url: 'https://media.example.com/radarr/api/v3',
          address: { scheme: 'https', machine: 'media.example.com', urlBase: '/radarr' },
        },
        radarrType
      );

      expect(screen.getByLabelText('Scheme')).toHaveValue('https');
      expect(screen.getByLabelText('Machine')).toHaveValue('media.example.com');
      expect(screen.getByLabelText('Port')).toHaveValue('');
      expect(screen.getByLabelText(/^URL base/)).toHaveValue('/radarr');
      expect(screen.queryByLabelText(/host url/i)).not.toBeInTheDocument();
    });

    it('says what changing the connection does', async () => {
      await edit(mockProvider, radarrType);

      expect(
        screen.getByText(
          "If you change how Warden connects, it forgets what it read here until the next refresh. Check any conditions and tasks that name this service's tags or profiles."
        )
      ).toBeInTheDocument();
    });

    it('does not say so outside the form', async () => {
      const user = userEvent.setup();
      render(
        <ProviderCard provider={mockProvider} tasks={[]} onUpdate={vi.fn()} onDelete={vi.fn()} />
      );
      await user.click(screen.getByRole('button', { name: /radarr main/i }));

      expect(screen.queryByText(/If you change how Warden connects/)).not.toBeInTheDocument();
    });

    it('sends the parts as they stand after the owner changes one', async () => {
      const { user, onUpdate } = await edit(
        {
          ...mockProvider,
          url: 'http://localhost:7878',
          address: { scheme: 'http', machine: 'localhost', port: 7878 },
        },
        radarrType
      );

      await user.clear(screen.getByLabelText('Port'));
      await user.type(screen.getByLabelText('Port'), '7879');
      await user.click(screen.getByRole('button', { name: /^save$/i }));

      expect(onUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ address: { scheme: 'http', machine: 'localhost', port: '7879' } })
      );
    });

    it('shows a saved address that cannot be read as parts, above empty fields to enter it again', async () => {
      const { user, onUpdate } = await edit(
        { ...mockProvider, url: 'ftp://nas/api/v3', address: null },
        radarrType
      );

      expect(screen.getByText(/enter it again to save/i)).toHaveTextContent('ftp://nas/api/v3');
      expect(screen.getByLabelText('Machine')).toHaveValue('');
      expect(screen.getByLabelText('Port')).toHaveValue('');

      await user.type(screen.getByLabelText('Machine'), 'nas');
      await user.click(screen.getByRole('button', { name: /^save$/i }));
      expect(onUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ address: { scheme: 'http', machine: 'nas' } })
      );
    });

    it('shows no address fields for a hosted type, and sends no address', async () => {
      const { user, onUpdate } = await edit(
        {
          ...mockProvider,
          type: 'TMDB',
          name: 'TMDB',
          url: 'https://api.themoviedb.org/3',
          address: null,
        },
        providerTypeDescriptor({
          type: 'TMDB',
          label: 'TMDB',
          defaultUrl: 'https://api.themoviedb.org/3',
        })
      );

      expect(screen.queryByLabelText('Machine')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /^save$/i }));
      expect(onUpdate.mock.calls[0][0]).not.toHaveProperty('address');
    });

    it('shows a refusal of an address part, in the words the server sent, and stays open', async () => {
      const refusal = 'The port must be a number from 1 to 65535.';
      const { user } = await edit(
        mockProvider,
        radarrType,
        vi.fn().mockRejectedValue(new Error(refusal))
      );

      await user.type(screen.getByLabelText('Port'), '9');
      await user.click(screen.getByRole('button', { name: /^save$/i }));

      expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
      expect(screen.getByLabelText('Port')).toBeInTheDocument();
    });

    it('shows the refusal of a connection test of the parts being edited', async () => {
      const refusal = 'Enter the machine the service runs on, like nas or 192.168.1.10.';
      server.use(mockProcedure(contract.providers.test, () => ({ ok: false, error: refusal })));
      const { user } = await edit(mockProvider, radarrType);

      await user.clear(screen.getByLabelText('Machine'));
      await user.click(screen.getAllByRole('button', { name: 'Test connection' })[0]);

      expect(await screen.findByRole('status')).toHaveTextContent(refusal);
    });
  });
});
