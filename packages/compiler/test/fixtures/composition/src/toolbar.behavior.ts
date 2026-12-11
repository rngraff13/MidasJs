import { Behavior, ChangeDetector } from "@midasjs/core";

@Behavior({ view: "./toolbar.behavior.html" })
export class ToolbarBehavior {
  saving = false;

  constructor(private readonly changes: ChangeDetector) {}

  save(): void {
    this.saving = true;
    this.changes.markForCheck();
  }

  dispose(): void {}
}
