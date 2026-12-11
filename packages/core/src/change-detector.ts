import type { Runtime } from "./runtime.js";

/**
 * Injectable per Component. Use it when state changes outside the paths the
 * framework already watches (template events, lifecycle hooks, navigation),
 * for example in timers, sockets, or third-party callbacks.
 */
export class ChangeDetector {
  /** Created by the framework; inject it instead of constructing it. */
  constructor(private readonly runtime: Runtime) {}

  /** Schedules a check on the next microtask. */
  markForCheck(): void {
    this.runtime.scheduleCheck();
  }

  /** Runs a check synchronously. */
  detectChanges(): void {
    this.runtime.detectChanges();
  }
}
