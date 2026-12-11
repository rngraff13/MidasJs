import { Component, EventEmitter, Input, Output, type OnDestroy, type OnInit } from "@midasjs/core";
import { LogService } from "./log.service.js";

@Component({ selector: "test-counter", view: "./counter.component.html" })
export class CounterComponent implements OnInit, OnDestroy {
  @Input() start = 0;
  @Output() changed = new EventEmitter<number>();
  count = 0;

  constructor(private readonly log: LogService) {}

  onInit(): void {
    this.count = this.start;
    this.log.write(`counter init ${this.start}`);
  }

  increment(): void {
    this.count++;
    this.changed.emit(this.count);
  }

  onDestroy(): void {
    this.log.write("counter destroy");
  }
}
