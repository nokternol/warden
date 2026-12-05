import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { ProviderClient } from '@server/modules/providers/connections/providerClient';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { server as mockedProviders } from '../../../../tests/mocks/server';

const LARGE_BODY = Buffer.alloc(4 * 1024 * 1024, 'x');
const CALLS = 10;

/** A real provider on 127.0.0.1 that answers every call with `status` and a large body, counting the connections open at once. */
async function providerAnswering(status: number) {
  let open = 0;
  let peak = 0;
  const provider = http.createServer((_, res) => {
    res.statusCode = status;
    res.setHeader('Content-Type', status === 200 ? 'application/json' : 'text/html');
    res.end(status === 200 ? '{"ok":true}' : LARGE_BODY);
  });
  provider.on('connection', (socket) => {
    open++;
    peak = Math.max(peak, open);
    socket.on('close', () => {
      open--;
    });
  });
  await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve));
  const { port } = provider.address() as AddressInfo;
  const client = new ProviderClient(`http://127.0.0.1:${port}`, 'Test', () => undefined);
  return { client, provider, open: () => open, peak: () => peak };
}

async function noneOpen(running: { open: () => number }): Promise<void> {
  await vi.waitFor(() => expect(running.open()).toBe(0), { timeout: 2000 });
}

const ignoringFailure = () => undefined;

describe('ProviderClient answers', () => {
  let provider: http.Server | undefined;

  // The mock interceptor wraps reply bodies, so cancelling one wouldn't reach the connection.
  beforeAll(() => mockedProviders.close());

  afterEach(async () => {
    vi.useRealTimers();
    provider?.closeAllConnections();
    await new Promise((resolve) => provider?.close(resolve));
    provider = undefined;
  });

  it('leaves no connection open after error answers with large bodies, one after another', async () => {
    const running = await providerAnswering(400);
    provider = running.provider;
    for (let i = 0; i < CALLS; i++) {
      await running.client.get('x').then(ignoringFailure, ignoringFailure);
    }
    await noneOpen(running);
    expect(running.peak()).toBeLessThanOrEqual(2);
  });

  it('leaves no connection open after a 404 taken as an answer', async () => {
    const running = await providerAnswering(404);
    provider = running.provider;
    for (let i = 0; i < CALLS; i++) {
      await running.client.get('x', { notFoundIsAnswer: true }).json();
    }
    await noneOpen(running);
    expect(running.peak()).toBeLessThanOrEqual(2);
  });

  it('lets go of the reply of each attempt the HTTP library retries', async () => {
    const running = await providerAnswering(503);
    provider = running.provider;
    for (let i = 0; i < 2; i++) {
      await running.client.get('x').then(ignoringFailure, ignoringFailure);
    }
    await noneOpen(running);
    expect(running.peak()).toBeLessThanOrEqual(2);
  });

  it.each([
    ['an answer', 200],
    ['an error answer', 400],
  ])('leaves no timer running after %s', async (_, status) => {
    const running = await providerAnswering(status);
    provider = running.provider;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await running.client.get('x').json().then(ignoringFailure, ignoringFailure);
    expect(vi.getTimerCount()).toBe(0);
  });
});
