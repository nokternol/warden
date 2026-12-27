/**
 * Maps each item through `fn` with at most `atOnce` calls open. Results come in item order. Once a
 * call fails no further call starts, and the whole rejects with the first failure.
 */
export async function mapAtMost<T, R>(
  items: readonly T[],
  atOnce: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  const queue = items.map((item, index) => ({ item, index }));
  let failure: { error: unknown } | undefined;
  const turn = async (): Promise<void> => {
    for (
      let next = queue.shift();
      next !== undefined && failure === undefined;
      next = queue.shift()
    ) {
      try {
        results[next.index] = await fn(next.item);
      } catch (error) {
        failure ??= { error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, turn));
  if (failure !== undefined) throw failure.error;
  return results;
}
