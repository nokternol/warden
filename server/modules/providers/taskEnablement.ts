import { isOfferedTask, type Scope } from '@contract/scope';
import type { MetadataProvider } from '@server/database/schema';
import { ValidationError } from '../../kernel/errors';
import { type ActuatorTask, type ActuatorTaskDescriptor, isMediaActuator } from './roles';

/**
 * Task availability: whether a task may run on a provider instance. It may when Warden offers it
 * (the scope declaration does not defer it for the instance's type), the instance declares it
 * (its `MediaActuator` role lists it) and the instance has it enabled (`settings.enabledTasks`,
 * default off). Configuration, saving an automation and running one all ask here, so the three
 * answer the same question one way.
 */

/** The provider row an instance was built from, as far as task availability reads it. */
type ProviderOfInstance = Pick<MetadataProvider, 'id' | 'type' | 'settings'>;

/** A declared, offered task as configuration lists it. */
export type OfferedTask = ActuatorTaskDescriptor & { enabled: boolean };

/** The settings key that holds the task ids an instance has enabled. */
export const ENABLED_TASKS_KEY = 'enabledTasks';

/**
 * The task ids an instance's settings enable. Absent or malformed settings enable nothing.
 */
export function readEnabledTaskIds(settings: Record<string, unknown> | null | undefined): string[] {
  const raw = settings?.[ENABLED_TASKS_KEY];
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : [];
}

/** The tasks a constructed provider declares; one that is not an actuator declares none. */
function declaredTasks(instance: object): ActuatorTask[] {
  return isMediaActuator(instance) ? instance.tasks() : [];
}

/** The instance's declared tasks that Warden offers, each with whether the instance enables it. */
export function offeredTasks(
  instance: object,
  provider: ProviderOfInstance,
  declared: Scope
): OfferedTask[] {
  const enabled = readEnabledTaskIds(provider.settings);
  return declaredTasks(instance)
    .filter((task) => isOfferedTask(declared, provider.type, task.id))
    .map(({ run: _run, ...descriptor }) => ({
      ...descriptor,
      enabled: enabled.includes(descriptor.id),
    }));
}

/**
 * The task `taskId` of the instance, when it may run there. Refuses with a `ValidationError`
 * naming which of offered, declared or enabled fails.
 */
export function runnableTask(
  instance: object,
  provider: ProviderOfInstance,
  declared: Scope,
  taskId: string
): ActuatorTask {
  if (!isOfferedTask(declared, provider.type, taskId)) {
    throw new ValidationError(`Task "${taskId}" is not offered for ${provider.type}`);
  }
  const task = declaredTasks(instance).find((t) => t.id === taskId);
  if (!task) {
    throw new ValidationError(`Provider instance ${provider.id} does not declare task "${taskId}"`);
  }
  if (!readEnabledTaskIds(provider.settings).includes(taskId)) {
    throw new ValidationError(
      `Task "${taskId}" is not enabled on provider instance ${provider.id}`
    );
  }
  return task;
}
