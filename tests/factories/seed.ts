import { faker } from '@faker-js/faker';
import { seed, setFaker } from 'zod-schema-faker/v4';

const FAKE_SEED = 42;
const ID_START = 1_000_001;

let idCounter = ID_START;

/**
 * Restarts the seeded fake-data stream.
 * Does not touch the id counter.
 */
export function seedFakes(): void {
  setFaker(faker);
  seed(FAKE_SEED);
}

/**
 * The next id in this test file's one sequence.
 * Starts at 1,000,001 so given ids and default ids never meet.
 */
export function nextId(): number {
  return idCounter++;
}

/**
 * Restarts the id counter at 1,000,001.
 */
export function restartIds(): void {
  idCounter = ID_START;
}

// Seed fakes when the module is first loaded so data built at module
// scope in any test file gets deterministic fakes.
seedFakes();
