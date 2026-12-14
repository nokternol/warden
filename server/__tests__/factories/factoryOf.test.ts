import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { factoryOf } from '../../../tests/factories/factoryOf';
import { nextId, seedFakes } from '../../../tests/factories/seed';

const SMALL_ID = 42;

const widgetSchema = z.object({
  name: z.string(),
  code: z.string().regex(/^[A-Z]{3}-\d{4}$/),
  createdAt: z.date(),
  nickname: z.string().optional(),
  kind: z.enum(['alpha', 'beta', 'gamma']),
  tags: z.array(z.string()).min(1),
  owner: z.object({
    first: z.string(),
    last: z.string(),
    address: z.object({ city: z.string(), zip: z.string() }),
  }),
});

describe('factoryOf', () => {
  it('a factory gives back the full shape when given nothing', () => {
    const widget = factoryOf(widgetSchema)();

    expect(widgetSchema.safeParse(widget).success).toBe(true);
  });

  it('given fields win at any depth', () => {
    const makeWidget = factoryOf(widgetSchema);
    const built = makeWidget({ name: 'Given name', owner: { address: { city: 'Leeds' } } });

    expect(built.name).toBe('Given name');
    expect(built.owner.address.city).toBe('Leeds');
    expect(built.owner.address.zip).toBeTypeOf('string');
    expect(built.owner.first).toBeTypeOf('string');
    expect(built.owner.last).toBeTypeOf('string');
  });

  it('an array given replaces the faked array whole', () => {
    const built = factoryOf(widgetSchema)({ tags: ['only'] });

    expect(built.tags).toEqual(['only']);
  });

  it('the same seed builds the same data', () => {
    const makeWidget = factoryOf(widgetSchema);

    seedFakes();
    const first = makeWidget();
    seedFakes();
    const second = makeWidget();

    expect(second).toEqual(first);
    expect(first.code).toMatch(/^[A-Z]{3}-\d{4}$/);
  });

  it('identifying fields built in two calls differ, and never meet a small id a test gives', () => {
    const first = nextId();
    const second = nextId();

    expect(first).not.toBe(second);
    expect(first).toBeGreaterThan(1_000_000);
    expect(second).toBeGreaterThan(1_000_000);
    expect(first).not.toBe(SMALL_ID);
  });

  it('a factory over a refined schema builds under five seeds', () => {
    const rangeSchema = z
      .object({ min: z.number().int(), max: z.number().int() })
      .refine((v) => v.min <= v.max);
    const makeRange = factoryOf(rangeSchema, () => ({ min: 1, max: 10 }));

    seedFakes();
    const builds = Array.from({ length: 5 }, () => makeRange());

    for (const range of builds) {
      expect(range.min).toBeLessThanOrEqual(range.max);
    }
  });

  it('an input factory returns the input form without decoding', () => {
    const countSchema = z.object({ count: z.string().transform(Number) });
    const makeCountInput = factoryOf(countSchema, undefined, { as: 'input' });

    const built = makeCountInput();

    expect(built.count).toBeTypeOf('string');
  });
});
