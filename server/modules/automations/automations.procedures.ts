import { api } from '@server/kernel/api';
import { ConflictError } from '@server/kernel/errors';
import { getChildLogger } from '@server/kernel/logger';
import type { AutomationsCradle } from './automations.registrations';

const log = getChildLogger('AutomationProcedures');

export function createAutomationProcedures(
  cradle: Pick<
    AutomationsCradle,
    'automationService' | 'automationRunService' | 'automationExecutor' | 'automationBlockService'
  >
) {
  const { automationService, automationRunService, automationExecutor, automationBlockService } =
    cradle;

  return api.automations.router({
    list: api.automations.list.handler(async ({ input }) =>
      automationService.list({ kind: input.kind })
    ),

    create: api.automations.create.handler(async ({ input }) => automationService.create(input)),

    updateStatus: api.automations.updateStatus.handler(async ({ input }) =>
      automationService.updateStatus(input.id, input.status)
    ),

    delete: api.automations.delete.handler(async ({ input }) => {
      await automationService.delete(input.id);
      return null;
    }),

    preview: api.automations.preview.handler(async ({ input }) =>
      automationExecutor.preview(input)
    ),

    run: api.automations.run.handler(async ({ input }) => {
      await automationService.getById(input.id);
      if (automationExecutor.isRunning(input.id)) {
        throw new ConflictError('This automation is already running.');
      }
      const started = { trigger: 'runNow' as const, consentedFindings: input.consentedFindings };
      void automationExecutor.execute(input.id, started).catch((err) => {
        log.error('Background automation run failed', { automationId: input.id, err });
      });
      return null;
    }),

    readiness: api.automations.readiness.handler(async ({ input }) =>
      automationExecutor.readiness(input.id)
    ),

    signOff: api.automations.signOff.handler(async ({ input }) => {
      await automationBlockService.signOff(input.id, input.findingId);
      return null;
    }),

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
