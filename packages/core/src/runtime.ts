import type { Injector } from "./di/injector.js";
import { MidasError } from "./errors.js";
import { HeadManager, type HeadContributor, type HeadDefinition } from "./head.js";
import type { ModuleGraph } from "./module-graph.js";
import type { Navigation } from "./routing/navigation.js";

/** Something the runtime can check for changes top-down. */
export interface Checkable {
  check(): void;
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as { then?: unknown } | null)?.then === "function";
}

const MAX_CHECK_PASSES = 10;

/**
 * Per-application runtime state: module graph, root injector, change-detection
 * scheduling, async tracking, and error reporting. Internal to the framework.
 */
export class Runtime {
  readonly roots = new Set<Checkable>();
  /** Root and routed Components implementing `head()`. */
  readonly headContributors = new Set<HeadContributor>();
  private head: HeadManager | null = null;
  private checkScheduled = false;
  private checking = false;
  private recheckRequested = false;
  private pending = 0;
  private stableWaiters: Array<() => void> = [];
  destroyed = false;
  /** Set by the Application right after construction. */
  navigation!: Navigation;

  constructor(
    readonly graph: ModuleGraph,
    readonly injector: Injector,
    private readonly onError: (error: unknown) => void,
  ) {}

  /** Requests a check on the next microtask. Multiple requests coalesce. */
  scheduleCheck(): void {
    if (this.checkScheduled || this.destroyed) {
      return;
    }
    this.checkScheduled = true;
    queueMicrotask(() => {
      this.checkScheduled = false;
      try {
        this.detectChanges();
      } catch (error) {
        this.reportError(error);
      }
      this.notifyIfStable();
    });
  }

  /** Checks every root component synchronously. */
  detectChanges(): void {
    if (this.destroyed) {
      return;
    }
    if (this.checking) {
      this.recheckRequested = true;
      return;
    }
    this.checking = true;
    try {
      let passes = 0;
      do {
        this.recheckRequested = false;
        if (++passes > MAX_CHECK_PASSES) {
          throw new MidasError(
            "CHANGE_DETECTION_LOOP",
            `Change detection did not stabilize after ${MAX_CHECK_PASSES} passes.`,
          );
        }
        for (const root of this.roots) {
          root.check();
        }
      } while (this.recheckRequested);
      this.updateHead();
    } finally {
      this.checking = false;
    }
  }

  /**
   * Runs framework-dispatched work (event handlers, lifecycle hooks). A check is
   * scheduled afterwards, and again when a returned Promise settles.
   */
  run(work: () => unknown): void {
    try {
      const result = work();
      if (isThenable(result)) {
        this.track(result);
      }
    } catch (error) {
      this.reportError(error);
    } finally {
      this.scheduleCheck();
    }
  }

  /**
   * Runs a lifecycle hook during a check. The current pass already renders any
   * synchronous changes, so a check is scheduled only when a returned Promise settles.
   */
  runHook(hook: () => unknown): void {
    try {
      const result = hook();
      if (isThenable(result)) {
        this.track(result);
      }
    } catch (error) {
      this.reportError(error);
    }
  }

  /** Applies the merged `head()` of the current contributors, root first. */
  private updateHead(): void {
    if (this.headContributors.size === 0 && !this.head) {
      return;
    }
    const contributors = [...this.headContributors].sort((a, b) => a.headDepth - b.headDepth);
    const document = contributors[0]?.document ?? this.head!.document;
    if (this.head?.document !== document) {
      this.head = new HeadManager(document);
    }
    const definitions: HeadDefinition[] = [];
    for (const contributor of contributors) {
      try {
        definitions.push(contributor.readHead());
      } catch (error) {
        this.reportError(error);
      }
    }
    this.head.update(definitions);
  }

  reportError(error: unknown): void {
    this.onError(error);
  }

  /** Resolves when no check is scheduled and no tracked Promise is pending. */
  async whenStable(): Promise<void> {
    while (this.pending > 0 || this.checkScheduled) {
      await new Promise<void>((resolve) => this.stableWaiters.push(resolve));
    }
  }

  private track(promise: PromiseLike<unknown>): void {
    this.pending++;
    Promise.resolve(promise)
      .catch((error: unknown) => this.reportError(error))
      .finally(() => {
        this.pending--;
        this.scheduleCheck();
        this.notifyIfStable();
      });
  }

  private notifyIfStable(): void {
    const waiters = this.stableWaiters;
    this.stableWaiters = [];
    for (const resolve of waiters) {
      resolve();
    }
  }
}
