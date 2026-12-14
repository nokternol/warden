import { contract } from '@contract/index';
import { user } from '@tests/factories/anyProgram';
import { mockProcedure } from '../contract';

const MOCK_USER = user({ id: 1, email: 'test@example.com', plexUsername: 'testuser' });

export const authHandlers = [
  mockProcedure(contract.auth.me, () => MOCK_USER),
  mockProcedure(contract.auth.plexLogin, () => MOCK_USER),
  mockProcedure(contract.auth.logout, () => ({ success: true })),
];
