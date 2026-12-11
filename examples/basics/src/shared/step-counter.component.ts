import { Component } from "@midasjs/core";
import { CounterBase } from "./counter-base.component.js";

@Component({ selector: "app-step-counter" })
export class StepCounterComponent extends CounterBase {
  readonly step = 5;
}
