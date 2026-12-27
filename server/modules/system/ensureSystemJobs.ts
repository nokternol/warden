import { isOfferedSystemJob, type Scope, scope } from '@contract/scope';
import { eq } from 'drizzle-orm';
import { automations } from '../../database/schema';
import type { DrizzleDb } from '../../kernel/db';
import { SYSTEM_JOBS } from './systemJobs';

/**
 * Creates each offered system job that is missing, renames those whose name changed, and removes a
 * deferred job's row so it is neither listed nor scheduled.
 */
export async function ensureSystemJobs(db: DrizzleDb, declared: Scope = scope): Promise<void> {
  const existing = await db
    .select({ id: automations.id, name: automations.name, taskId: automations.taskId })
    .from(automations)
    .where(eq(automations.kind, 'system'));

  for (const job of SYSTEM_JOBS) {
    const row = existing.find(({ taskId }) => taskId === job.taskId);
    if (!isOfferedSystemJob(declared, job.taskId)) {
      if (row) await db.delete(automations).where(eq(automations.id, row.id));
    } else if (!row) {
      await db.insert(automations).values({ ...job, kind: 'system' });
    } else if (row.name !== job.name) {
      await db.update(automations).set({ name: job.name }).where(eq(automations.id, row.id));
    }
  }
}
