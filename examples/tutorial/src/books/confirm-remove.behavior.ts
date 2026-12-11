import { Behavior, EventEmitter } from "@midasjs/core";

/**
 * A remove button that asks before it acts. The owning page decides what
 * removing means by subscribing to `confirmed`; the Behavior owns only the
 * interaction (Behaviors inject nothing but ChangeDetector).
 */
@Behavior({ view: "./confirm-remove.behavior.html" })
export class ConfirmRemoveBehavior {
  label = "Remove";
  pending = false;
  readonly confirmed = new EventEmitter<void>();

  ask(): void {
    this.pending = true;
  }

  confirm(): void {
    this.pending = false;
    this.confirmed.emit();
  }

  cancel(): void {
    this.pending = false;
  }

  dispose(): void {
    this.pending = false;
  }
}
