import { ChangeDetector, Component, type OnDestroy, type OnInit } from "@midasjs/core";

/**
 * Timers are outside the paths Midas watches automatically, so this component
 * asks for a check explicitly with `markForCheck()`.
 */
@Component({ selector: "app-clock", view: "./clock.component.html" })
export class ClockComponent implements OnInit, OnDestroy {
  time = "";
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly changes: ChangeDetector) {}

  onInit(): void {
    this.tick();
    this.timer = setInterval(() => {
      this.tick();
      this.changes.markForCheck();
    }, 1000);
  }

  onDestroy(): void {
    clearInterval(this.timer);
  }

  private tick(): void {
    this.time = new Date().toLocaleTimeString();
  }
}
