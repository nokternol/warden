/**
 * Whether an automation acting in a provider has a run underway. Declared here and implemented by
 * the automation executor in `automations`, which holds the runs in flight; deleting a provider
 * asks it first, since the delete takes the provider's automations with it.
 */
export interface RunningAutomations {
  isRunningIn(providerId: number): Promise<boolean>;
}
