import {
  ErrorAnswer,
  NoAnswerInTime,
} from '@server/modules/providers/connections/providerCallFailure';
import {
  actOnAll,
  actOnEach,
  type TargetResult,
  type TaskReport,
} from '@server/modules/providers/taskReport';
import { describe, expect, it } from 'vitest';

const done: TargetResult = { outcome: 'done' };
const notDone = (reason: string): TargetResult => ({ outcome: 'notDone', reason });
const unconfirmed = (reason: string): TargetResult => ({ outcome: 'unconfirmed', reason });
const report = (entries: Record<number, TargetResult>): TaskReport =>
  new Map(Object.entries(entries).map(([id, result]) => [Number(id), result]));
const refused = new ErrorAnswer('Radarr', 400);
const silent = new NoAnswerInTime('Radarr');

/** A call that stays unanswered until the test answers it. */
function held() {
  let resolve: () => void = () => {};
  let reject: (error: Error) => void = () => {};
  const promise = new Promise<void>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

describe('task report', () => {
  it('reports every title after one is refused, once the others have answered', async () => {
    const calls = { 1: held(), 2: held(), 3: held() };
    const reported = actOnEach([1, 2, 3] as const, (id) => calls[id].promise);

    calls[1].reject(refused);
    calls[2].resolve();
    calls[3].reject(silent);

    expect(await reported).toEqual(
      report({
        1: notDone('Radarr answered with an error (400)'),
        2: done,
        3: unconfirmed('Radarr took too long to answer'),
      })
    );
  });

  it('gives each title its own answer, for every mix of answers over 0 to 4 titles', async () => {
    const answers = [
      { answer: () => Promise.resolve(), result: done },
      { answer: () => Promise.reject(refused), result: notDone(refused.message) },
      { answer: () => Promise.reject(silent), result: unconfirmed(silent.message) },
    ];
    let mixes = [[] as typeof answers];
    const everyMix = [...mixes];
    for (let titles = 1; titles <= 4; titles++) {
      mixes = mixes.flatMap((mix) => answers.map((answer) => [...mix, answer]));
      everyMix.push(...mixes);
    }

    const reports = await Promise.all(
      everyMix.map((mix) =>
        actOnEach(
          mix.map((_, id) => id),
          (id) => mix[id].answer()
        )
      )
    );

    expect(reports).toHaveLength(121);
    expect(reports).toEqual(
      everyMix.map((mix) => report(Object.fromEntries(mix.map(({ result }, id) => [id, result]))))
    );
  });

  it('does not confirm a title when the failure is not the service’s, and keeps its text out', async () => {
    const reported = await actOnEach([1], () =>
      Promise.reject(new Error('http://h/?apikey=SECRET'))
    );

    expect(reported.get(1)).toEqual({
      outcome: 'unconfirmed',
      reason: expect.stringMatching(/^(?!.*SECRET).+$/),
    });
  });

  it('acts on 4 titles at once, and starts the next only when one is answered', async () => {
    const started: number[] = [];
    const calls = { 1: held(), 2: held(), 3: held(), 4: held(), 5: held(), 6: held() };
    const fifthStarted = held();
    const reported = actOnEach([1, 2, 3, 4, 5, 6] as const, (id) => {
      started.push(id);
      if (id === 5) fifthStarted.resolve();
      return calls[id].promise;
    });

    expect(started).toEqual([1, 2, 3, 4]);
    calls[2].reject(refused);
    await fifthStarted.promise;

    expect(started).toEqual([1, 2, 3, 4, 5]);
    calls[1].resolve();
    calls[3].resolve();
    calls[4].resolve();
    calls[5].resolve();
    calls[6].resolve();
    expect((await reported).size).toBe(6);
  });

  it('gives every title the one answer', async () => {
    expect(await actOnAll([1, 2], () => Promise.resolve())).toEqual(report({ 1: done, 2: done }));
    expect(await actOnAll([1, 2], () => Promise.reject(refused))).toEqual(
      report({ 1: notDone(refused.message), 2: notDone(refused.message) })
    );
    expect(await actOnAll([1, 2], () => Promise.reject(silent))).toEqual(
      report({ 1: unconfirmed(silent.message), 2: unconfirmed(silent.message) })
    );
  });

  it('fails when the call fails and names no titles', async () => {
    await expect(actOnAll([], () => Promise.reject(refused))).rejects.toBe(refused);
  });
});
