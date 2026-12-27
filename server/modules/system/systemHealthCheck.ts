import type { Scope } from '@contract/scope';
import { scope } from '@contract/scope';
import type { DrizzleDb } from '../../kernel/db';
import { ensureSystemJobs } from './ensureSystemJobs';

export async function systemHealthCheck(db: DrizzleDb, declared: Scope = scope): Promise<void> {
  await ensureSystemJobs(db, declared);
}
