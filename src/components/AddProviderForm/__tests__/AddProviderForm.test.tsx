import { contract } from '@contract/index';
import type { ProviderTypeDescriptor } from '@contract/providers';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { providerTypeDescriptor } from '@tests/factories/anyProgram';
import { describe, expect, it, vi } from 'vitest';
import { mockProcedure } from '../../../../tests/mocks/contract';
import { server } from '../../../../tests/mocks/server';
import AddProviderForm from '../index';

const types: ProviderTypeDescriptor[] = [
  providerTypeDescriptor({ type: 'RADARR', label: 'Radarr', apiPath: '/api/v3' }),
  providerTypeDescriptor({ type: 'SEERR', label: 'Seerr', apiPath: '' }),
];

describe('AddProviderForm', () => {
  it('offers exactly the served provider types, by their labels', () => {
    render(<AddProviderForm types={types} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    const options = within(screen.getByLabelText('Type')).getAllByRole(
      'option'
    ) as HTMLOptionElement[];
    expect(options.map((o) => [o.value, o.textContent])).toEqual([
      ['RADARR', 'Radarr'],
      ['SEERR', 'Seerr'],
    ]);
  });

  it('renders the Add provider heading', () => {
    render(<AddProviderForm types={types} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText('Add provider')).toBeInTheDocument();
  });

  it('calls onCancel when Cancel is clicked', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(<AddProviderForm types={types} onSubmit={vi.fn()} onCancel={onCancel} />);
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('calls onSubmit with provider params when form is submitted', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    // Blurring the URL field fires a connection test; the test owns that endpoint
    // so the request is handled rather than falling through as unhandled.
    server.use(mockProcedure(contract.providers.test, () => ({ ok: true })));

    render(<AddProviderForm types={types} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await user.selectOptions(screen.getByLabelText('Type'), 'RADARR');
    await user.type(screen.getByLabelText('Name'), 'My Radarr');
    await user.type(screen.getByLabelText('Machine'), 'localhost');
    await user.click(screen.getByRole('button', { name: /save/i }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'RADARR',
        name: 'My Radarr',
      })
    );
  });

  it('shows scheme (http), machine, port filled with the default port, and URL base, and no whole-address field', () => {
    const served: ProviderTypeDescriptor[] = [
      providerTypeDescriptor({
        type: 'RADARR',
        label: 'Radarr',
        apiPath: '/api/v3',
        defaultPort: 7878,
      }),
    ];
    render(<AddProviderForm types={served} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByLabelText('Scheme')).toHaveValue('http');
    expect(
      within(screen.getByLabelText('Scheme'))
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual(['http', 'https']);
    expect(screen.getByLabelText('Machine')).toHaveValue('');
    expect(screen.getByLabelText('Port')).toHaveValue('7878');
    expect(screen.getByLabelText(/^URL base/)).toHaveValue('');
    expect(screen.getByText(/own URL Base set/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/host url/i)).not.toBeInTheDocument();
  });

  it('sends the scheme, machine and port as entered, leaving the checking and API path to the server', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const served: ProviderTypeDescriptor[] = [
      providerTypeDescriptor({
        type: 'RADARR',
        label: 'Radarr',
        apiPath: '/api/v4',
        defaultPort: 7878,
      }),
    ];

    render(<AddProviderForm types={served} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'My Radarr');
    await user.selectOptions(screen.getByLabelText('Scheme'), 'https');
    await user.type(screen.getByLabelText('Machine'), 'media.example.com');
    await user.clear(screen.getByLabelText('Port'));
    await user.type(screen.getByLabelText(/^URL base/), '/radarr');
    await user.click(screen.getByRole('button', { name: /save/i }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        address: { scheme: 'https', machine: 'media.example.com', urlBase: '/radarr' },
      })
    );
  });

  it('sends the port and no URL base when the port is left as filled in and the URL base empty', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const served: ProviderTypeDescriptor[] = [
      providerTypeDescriptor({
        type: 'RADARR',
        label: 'Radarr',
        apiPath: '/api/v3',
        defaultPort: 7878,
      }),
    ];

    render(<AddProviderForm types={served} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'My Radarr');
    await user.type(screen.getByLabelText('Machine'), 'nas');
    await user.click(screen.getByRole('button', { name: /save/i }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ address: { scheme: 'http', machine: 'nas', port: '7878' } })
    );
  });

  it('shows no address fields for a hosted type, and sends no address', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const served: ProviderTypeDescriptor[] = [
      providerTypeDescriptor({ type: 'RADARR', label: 'Radarr', apiPath: '/api/v3' }),
      providerTypeDescriptor({
        type: 'TMDB',
        label: 'TMDB',
        apiPath: '',
        defaultUrl: 'https://api.themoviedb.org/3',
      }),
    ];

    render(<AddProviderForm types={served} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await user.selectOptions(screen.getByLabelText('Type'), 'TMDB');

    for (const field of ['Scheme', 'Machine', 'Port'])
      expect(screen.queryByLabelText(field)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^URL base/)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Name'), 'Movies');
    await user.type(screen.getByLabelText(/^API key/), 'k');
    await user.click(screen.getByRole('button', { name: /save/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ type: 'TMDB' }));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('address');
  });

  it('shows the refusal of an address part in the words the server sent, and keeps what was entered', async () => {
    const refusal = 'The port must be a number from 1 to 65535.';
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(new Error(refusal));
    const served: ProviderTypeDescriptor[] = [
      providerTypeDescriptor({
        type: 'RADARR',
        label: 'Radarr',
        apiPath: '/api/v3',
        defaultPort: 7878,
      }),
    ];

    render(<AddProviderForm types={served} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'My Radarr');
    await user.type(screen.getByLabelText('Machine'), 'nas');
    await user.clear(screen.getByLabelText('Port'));
    await user.type(screen.getByLabelText('Port'), '70000');
    await user.click(screen.getByRole('button', { name: /save/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
    expect(screen.getByLabelText('Port')).toHaveValue('70000');
  });

  it('leaves an empty machine to the server to refuse, on save and on test', async () => {
    const refusal = 'Enter the machine the service runs on, like nas or 192.168.1.10.';
    server.use(mockProcedure(contract.providers.test, () => ({ ok: false, error: refusal })));
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(new Error(refusal));
    render(<AddProviderForm types={types} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'My Radarr');

    await user.click(screen.getByRole('button', { name: 'Test connection' }));
    expect(await screen.findByRole('status')).toHaveTextContent(refusal);

    await user.click(screen.getByRole('button', { name: /save/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
  });

  it('starts on the first served type', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    server.use(mockProcedure(contract.providers.test, () => ({ ok: true })));
    const served: ProviderTypeDescriptor[] = [
      providerTypeDescriptor({ type: 'PLEX', label: 'Plex', apiPath: '' }),
      providerTypeDescriptor({ type: 'RADARR', label: 'Radarr', apiPath: '/api/v3' }),
    ];

    render(<AddProviderForm types={served} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), 'My Plex');
    await user.type(screen.getByLabelText('Machine'), 'localhost');
    await user.click(screen.getByRole('button', { name: /save/i }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ type: 'PLEX' }));
  });

  it('says no provider types are available, and cannot be saved, when none are served', () => {
    render(<AddProviderForm types={[]} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.queryByText(/no provider types are available/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });

  it('says the provider types are loading, and cannot be saved, until they arrive', () => {
    render(<AddProviderForm types={undefined} onSubmit={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.queryByText(/loading provider types/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });
});
