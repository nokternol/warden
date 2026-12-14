import { api } from '@app/lib/api/client';
import { contract } from '@contract/index';
import { automation as buildAutomation } from '@tests/factories/anyProgram';
import { describe, expect, it } from 'vitest';
import { mockProcedure } from '../../../../tests/mocks/contract';
import { server } from '../../../../tests/mocks/server';

const automation = buildAutomation({ id: 3, name: 'Weekly search', query: null, provider: null });

describe('mockProcedure', () => {
  it("serves the resolver's output at the procedure's own method and path", async () => {
    server.use(mockProcedure(contract.automations.list, () => [automation]));

    await expect(api.automations.list({})).resolves.toEqual([automation]);
  });
});
