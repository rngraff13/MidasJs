import { Component, Input } from "@midasjs/core";

/** A tiny component with an input, used as an island in the tutorial. */
@Component({ selector: "live-counter", view: "./live-counter.component.html" })
export class LiveCounterComponent {
  @Input() start = 0;
  count = 0;

  onInit(): void {
    this.count = this.start;
  }
}
