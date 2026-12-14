import type { z } from 'zod';
import { fake } from 'zod-schema-faker/v4';

/** Every field optional at every depth; arrays and other values are given whole. An array may be
 *  given read-only, since it replaces the built one rather than being changed. */
export type DeepPartial<T> = T extends readonly (infer U)[]
  ? readonly U[]
  : T extends Date
    ? T
    : T extends object
      ? { [K in keyof T]?: DeepPartial<T[K]> }
      : T;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date)
  );
}

/**
 * Writes the given fields over the base, field by field into nested objects. Arrays, dates and
 * every other value replace the base's whole. The base is fresh for each build, so it is
 * written in place. An `undefined` field is skipped, unless `undefinedRemoves`: then it takes the
 * field out, so a default can make an optional field absent where the faker would invent one. An
 * empty-object default replaces the built value.
 */
function mergeInto<T>(base: T, given: unknown, undefinedRemoves = false): T {
  if (!isPlainObject(base) || !isPlainObject(given)) return base;
  const target: Record<string, unknown> = base;
  for (const [key, value] of Object.entries(given)) {
    if (value === undefined) {
      if (undefinedRemoves) delete target[key];
      continue;
    }
    const current = target[key];
    // A default of `{}` says "empty": it replaces what the faker built, so a record such as an id
    // map holds only what a test then gives.
    const emptiesBuilt =
      undefinedRemoves && isPlainObject(value) && Object.keys(value).length === 0;
    target[key] =
      isPlainObject(current) && isPlainObject(value) && !emptiesBuilt
        ? mergeInto(current, value, undefinedRemoves)
        : value;
  }
  return base;
}

/**
 * Turns a Zod schema into a test-data factory: a function that builds fake values of the schema
 * from only the fields given. It fakes the schema's input, writes the realistic defaults over it
 * (a default of `undefined` makes an optional field absent),
 * then decodes and writes the given fields. Nothing re-parses the result, so a test may build a
 * value that breaks a refinement on purpose. The defaults' own type parameter keeps their
 * literal values, such as an enum member written as text, from widening to `string`.
 * With `{ as: 'input' }` it gives the input form, not
 * decoded, for data the code under test parses itself.
 */
export function factoryOf<S extends z.ZodType, const D extends DeepPartial<z.input<S>>>(
  schema: S,
  defaults: (() => D) | undefined,
  options: { as: 'input' }
): (given?: DeepPartial<z.input<S>>) => z.input<S>;
export function factoryOf<S extends z.ZodType, const D extends DeepPartial<z.input<S>>>(
  schema: S,
  defaults?: () => D
): (given?: DeepPartial<z.output<S>>) => z.output<S>;
export function factoryOf<S extends z.ZodType>(
  schema: S,
  defaults?: () => DeepPartial<z.input<S>>,
  options?: { as: 'input' }
) {
  return (given?: unknown) => {
    const input = mergeInto(fake(schema), defaults?.(), true);
    if (options?.as === 'input') return mergeInto(input, given);
    return mergeInto(schema.parse(input), given);
  };
}
