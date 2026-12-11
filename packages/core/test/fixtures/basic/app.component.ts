import { ChangeDetector, Component } from "@midasjs/core";
import { LogService } from "./log.service.js";

@Component({ selector: "test-app", view: "./app.component.html" })
export class AppComponent {
  name = "Ada";
  items = ["a", "b", "c"];
  showCounter = true;
  lastChange: number | null = null;
  agreed = false;

  constructor(
    readonly log: LogService,
    readonly changes: ChangeDetector,
  ) {}

  onChanged(value: number): void {
    this.lastChange = value;
  }

  async rename(): Promise<void> {
    await Promise.resolve();
    this.name = "Grace";
  }
}
