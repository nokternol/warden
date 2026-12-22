import type { ActuatorTask } from '@server/modules/providers/roles';
import type { TaskReport } from '@server/modules/providers/taskReport';
import { describe, expectTypeOf, it } from 'vitest';

describe('task report', () => {
  it('a task must report', () => {
    expectTypeOf<ActuatorTask['run']>().returns.resolves.toEqualTypeOf<TaskReport>();
  });
});
