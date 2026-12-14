import { describe, expect, it } from 'vitest';
import { seedFakes } from '../../../tests/factories/seed';
import * as factories from '../../../tests/factories/serverOnly';

const SEEDS = 5;

describe('serverOnly factories', () => {
  it('every factory builds under five seeds', () => {
    for (let run = 0; run < SEEDS; run++) {
      seedFakes();
      for (const [name, build] of Object.entries(factories)) {
        expect(() => build(), `${name} run ${run}`).not.toThrow();
      }
    }
  });
});
