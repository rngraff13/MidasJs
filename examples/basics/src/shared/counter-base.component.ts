import { AbstractComponent, EventEmitter, Input, Output, type OnInit } from "@midasjs/core";

/**
 * Shared counter state, behavior, and view. Concrete counters specialize it
 * by choosing a step; they inherit the view because they declare none.
 */
@AbstractComponent({ view: "./counter-base.component.html" })
export abstract class CounterBase implements OnInit {
  @Input() start = 0;
  @Output() changed = new EventEmitter<number>();
  count = 0;

  abstract readonly step: number;

  onInit(): void {
    this.count = this.start;
  }

  increment(): void {
    this.count += this.step;
    this.changed.emit(this.count);
  }

  reset(): void {
    this.count = this.start;
    this.changed.emit(this.count);
  }
}
