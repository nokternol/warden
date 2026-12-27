import { mapAtMost } from '@server/modules/additions/inTurns';
import { describe, expect, it } from 'vitest';

describe('mapAtMost', () => {
  it('never has more than the limit open, and starts nothing after a failure', async () => {
    let open = 0;
    let peak = 0;
    let started = 0;
    const work = async (n: number) => {
      open += 1;
      peak = Math.max(peak, open);
      started += 1;
      await Promise.resolve();
      open -= 1;
      if (n === 2) throw new Error('two');
      return n;
    };

    await expect(mapAtMost([1, 2, 3, 4, 5, 6], 2, work)).rejects.toThrow('two');

    expect(peak).toBeLessThanOrEqual(2);
    expect(started).toBeLessThanOrEqual(3);
  });

  it('rejects with the first failure in time, not a later one', async () => {
    const work = async (n: number) => {
      if (n === 2) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        throw new Error('two');
      }
      if (n === 3) throw new Error('three');
      return n;
    };

    await expect(mapAtMost([1, 2, 3], 3, work)).rejects.toThrow('three');
  });

  it('answers in item order', async () => {
    const doubled = await mapAtMost([3, 1, 2], 2, async (n) => n * 2);

    expect(doubled).toEqual([6, 2, 4]);
  });
});
