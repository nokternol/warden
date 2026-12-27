/**
 * The system jobs Warden declares and keeps for itself. `taskId` identifies a job and is stored on
 * its automation row, so it never changes; `name` is what the owner reads on System and Runs;
 * `schedule` is the default a job starts with, and a stored job keeps its own.
 */
export const SYSTEM_JOBS = [
  {
    name: 'Catalog refresh',
    taskId: 'system:identity-resolution',
    schedule: '0 * * * *',
  },
  { name: 'Enrichment', taskId: 'system:enrichment', schedule: '0 */6 * * *' },
  { name: 'Library additions', taskId: 'system:additions', schedule: '30 4 * * *' },
] as const;

export type SystemJobId = (typeof SYSTEM_JOBS)[number]['taskId'];

/** Whether a stored task id names a declared system job. */
export function isSystemJobId(taskId: string): taskId is SystemJobId {
  return SYSTEM_JOBS.some((job) => job.taskId === taskId);
}
