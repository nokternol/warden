import type { DrizzleDb } from '@server/kernel/db';

/** Whether a value is a query builder: a thenable, which a read awaits. */
function isBuilder(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof value.then === 'function'
  );
}

/**
 * A database that reports a change once one of its reads completes while `armed` is true. The
 * change lands after the read's rows are in hand and before the caller writes, so a test can make a
 * server change during a store's own read, as a request handled in that gap would. Every query
 * builder a read returns is watched, including the one `from` returns.
 */
export function changingAfterReads(
  db: DrizzleDb,
  change: () => void,
  armed: () => boolean
): DrizzleDb {
  /** A query builder whose completed read reports the change; chained calls stay watched. */
  const watched = <T extends object>(builder: T): T =>
    new Proxy(builder, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key, target);
        if (key === 'then' && isBuilder(target)) {
          return (resolve: (rows: unknown) => unknown, reject: (err: unknown) => unknown) =>
            target
              .then((rows: unknown) => {
                if (armed()) change();
                return rows;
              })
              .then(resolve, reject);
        }
        if (typeof value !== 'function') return value;
        return (...args: unknown[]) => {
          const next: unknown = Reflect.apply(value, target, args);
          return typeof next === 'object' && next !== null && 'then' in next ? watched(next) : next;
        };
      },
    });
  return new Proxy(db, {
    get(target, prop) {
      if (prop !== 'select') return Reflect.get(target, prop, target);
      return (...args: unknown[]) => watched(Reflect.apply(target.select, target, args));
    },
  });
}
