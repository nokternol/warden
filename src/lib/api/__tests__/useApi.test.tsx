import { api } from '@app/lib/api/client';
import { useApi } from '@app/lib/api/useApi';
import { renderHook, waitFor } from '@testing-library/react';
import { automation as buildAutomation } from '@tests/factories/anyProgram';
import { HttpResponse, http } from 'msw';
import type React from 'react';
import { SWRConfig } from 'swr';
import { describe, expect, it } from 'vitest';
import { server } from '../../../../tests/mocks/server';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
);

const automation = buildAutomation({ id: 7, name: 'Nightly unmonitor' });

describe('useApi', () => {
  it('returns the payload a contract procedure answers, not the envelope around it', async () => {
    server.use(
      http.get('/api/automations', () => HttpResponse.json({ status: 'ok', data: [automation] }))
    );

    const { result } = renderHook(() => useApi(api.automations.list, {}), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual([automation]));
  });
});
