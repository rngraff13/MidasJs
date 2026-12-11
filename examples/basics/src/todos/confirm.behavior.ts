import { Behavior, EventEmitter } from "@midasjs/core";

/**
 * A two-step confirmation button. The owning Component sets `label` and
 * subscribes to `confirmed`; the Behavior owns the presentation and the
 * pending state.
 */
@Behavior({ view: "./confirm.behavior.html" })
export class ConfirmBehavior {
  label = "Confirm";
  disabled = false;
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
