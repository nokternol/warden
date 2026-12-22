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

/** One request per title. Waits for every answer before reporting. */
export async function actOnEach<Id extends ActuatorTargetId>(
  ids: readonly Id[],
  act: (id: Id) => Promise<unknown>
): Promise<TaskReport> {
  const settled = await Promise.allSettled(ids.map((id) => act(id)));
  return new Map(
    ids.map((id, index) => {
      const answer = settled[index];
      return [id, answer.status === 'fulfilled' ? { outcome: 'done' } : resultOf(answer.reason)];
    })
  );
}
