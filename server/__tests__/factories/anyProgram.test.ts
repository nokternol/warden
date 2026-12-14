import { describe, expect, it } from 'vitest';
import * as factories from '../../../tests/factories/anyProgram';
import { seedFakes } from '../../../tests/factories/seed';

const SEEDS = 5;

describe('anyProgram factories', () => {
  it('every factory builds under five seeds', () => {
    for (let run = 0; run < SEEDS; run++) {
      seedFakes();
      for (const [name, build] of Object.entries(factories)) {
        expect(() => build(), `${name} run ${run}`).not.toThrow();
      }
    }
  });

  it('identifying fields of two builds differ and sit above any id a test gives', () => {
    const first = factories.radarrMovie();
    const second = factories.radarrMovie();

    expect(first.id).not.toBe(second.id);
    expect(first.tmdbId).not.toBe(second.tmdbId);
    expect(Math.min(first.id, first.tmdbId)).toBeGreaterThan(1_000_000);
  });
});
