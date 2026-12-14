import { describe, it } from 'vitest';
import { z } from 'zod';
import { factoryOf } from '../../../tests/factories/factoryOf';

const titleSchema = z.object({
  kind: z.enum(['movie', 'series']),
  years: z.array(z.number()),
  owner: z.object({ role: z.literal('admin') }).nullable(),
});

describe('a test-data factory', () => {
  it('takes realistic defaults written as the literal text of an enum', () => {
    factoryOf(titleSchema, () => ({ kind: 'movie', years: [1999], owner: { role: 'admin' } }));
  });
});
