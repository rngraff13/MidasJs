import { Module } from "@midasjs/core";
import { ConfirmDemoComponent } from "./confirm-demo.component.js";
import { ConfirmBehavior } from "./confirm.behavior.js";
import { LiveCounterComponent } from "./live-counter.component.js";

@Module({ components: [LiveCounterComponent, ConfirmDemoComponent], exports: [LiveCounterComponent, ConfirmDemoComponent], behaviors: [ConfirmBehavior] })
export class DemosModule {}
