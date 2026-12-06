/**
 * A working, in-memory stand-in for the automation scheduler: it keeps which automations are on
 * the schedule, by id, with their cron expression, and starts no timers. A test reads `onSchedule`
 * to see what the code under test put on the schedule.
 */
export class InMemorySchedule {
  readonly onSchedule = new Map<number, string>();

  schedule(automation: { id: number; name: string; schedule: string }): void {
    this.onSchedule.set(automation.id, automation.schedule);
  }

  unschedule(id: number): void {
    this.onSchedule.delete(id);
  }

  scheduledIds(): number[] {
    return [...this.onSchedule.keys()];
  }

  stopAll(): void {
    this.onSchedule.clear();
  }
}
