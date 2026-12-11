import { Behavior, EventEmitter } from "@midasjs/core";

/** Confirm-before-acting, as in the tutorial's ConfirmRemoveBehavior. */
@Behavior({ view: "./confirm.behavior.html" })
export class ConfirmBehavior {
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
}
