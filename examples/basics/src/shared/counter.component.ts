import { Component } from "@midasjs/core";
import { CounterBase } from "./counter-base.component.js";

@Component({ selector: "app-counter" })
export class CounterComponent extends CounterBase {
  readonly step = 1;
}
