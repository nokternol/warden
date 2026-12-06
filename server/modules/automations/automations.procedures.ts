import { api } from '@server/kernel/api';
import { ConflictError } from '@server/kernel/errors';
import { getChildLogger } from '@server/kernel/logger';
import type { AutomationsCradle } from './automations.registrations';

const log = getChildLogger('AutomationProcedures');

export function createAutomationProcedures(
  cradle: Pick<
    AutomationsCradle,
    'automationService' | 'automationRunService' | 'automationExecutor'
  >
) {
  const { automationService, automationRunService, automationExecutor } = cradle;

  return api.automations.router({
    list: api.automations.list.handler(async ({ input }) =>
      automationService.list({ kind: input.kind })
    ),

    create: api.automations.create.handler(async ({ input }) => automationService.create(input)),

    updateStatus: api.automations.updateStatus.handler(async ({ input }) =>
      automationService.updateStatus(input.id, input.status)
    ),

    delete: api.automations.delete.handler(async ({ input }) => {
      // A run's task would carry on acting for an automation the owner has already removed.
      if (automationExecutor.isRunning(input.id)) {
        throw new ConflictError(
          "This automation is running, so it can't be deleted. Delete it once the run finishes."
        );
      }
      await automationService.delete(input.id);
      return null;
    }),

    run: api.automations.run.handler(async ({ input }) => {
      await automationService.getById(input.id);
      if (automationExecutor.isRunning(input.id)) {
        throw new ConflictError('This automation is already running.');
      }
      void automationExecutor.execute(input.id, { trigger: 'runNow' }).catch((err) => {
        log.error('Background automation run failed', { automationId: input.id, err });
      });
      return null;
    }),

    readiness: api.automations.readiness.handler(async ({ input }) =>
      automationExecutor.readiness(input.id)
    ),

    matches: api.automations.matches.handler(async ({ input }) =>
      automationExecutor.matches(input.id, input)
    ),

    runs: api.automations.runs.handler(async ({ input }) => {
      const [data, total] = await Promise.all([
        automationRunService.listRuns(input),
        automationRunService.countRuns(input),
      ]);
      return { data, total };
    }),

    runItems: api.automations.runItems.handler(async ({ input }) =>
      automationRunService.listRunItems(input.runId, input)
    ),
  });
}
