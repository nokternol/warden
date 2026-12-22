import { ProviderCallFailure } from '@server/modules/providers/connections/providerCallFailure';
import type { ActuatorTargetId } from '@server/modules/providers/roles';

export type TargetResult =
  { outcome: 'done' } | { outcome: 'notDone' | 'unconfirmed'; reason: string };

export type TaskReport = ReadonlyMap<ActuatorTargetId, TargetResult>;

/** A failure that is not the provider's own is not told to the record, since its text can carry the address or key. */
const UNKNOWN_FAILURE_REASON = 'The call failed without an answer from the provider';

function resultOf(error: unknown): TargetResult {
  if (!(error instanceof ProviderCallFailure)) {
    return { outcome: 'unconfirmed', reason: UNKNOWN_FAILURE_REASON };
  }
  return error.provesNotDone
    ? { outcome: 'notDone', reason: error.message }
    : { outcome: 'unconfirmed', reason: error.message };
}

/** Most requests in flight at once; a request answered frees its place for the next title. */
const TARGETS_AT_ONCE = 4;

/** One request per title. Waits for every answer before reporting. */
export async function actOnEach<Id extends ActuatorTargetId>(
  ids: readonly Id[],
  act: (id: Id) => Promise<unknown>
): Promise<TaskReport> {
  const results = new Array<TargetResult>(ids.length);
  let next = 0;
  const lane = async () => {
    while (next < ids.length) {
      const index = next++;
      try {
        await act(ids[index]);
        results[index] = { outcome: 'done' };
      } catch (error) {
        results[index] = resultOf(error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(TARGETS_AT_ONCE, ids.length) }, lane));
  return new Map(ids.map((id, index) => [id, results[index]]));
}
