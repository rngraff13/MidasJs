import { Module } from "@midasjs/core";
import { ClockComponent } from "./clock.component.js";
import { CounterComponent } from "./counter.component.js";
import { ExcerptPipe } from "./excerpt.pipe.js";
import { StepCounterComponent } from "./step-counter.component.js";

@Module({
  components: [ClockComponent, CounterComponent, StepCounterComponent],
  pipes: [ExcerptPipe],
  partials: ["./stat.partial.html"],
  exports: [ClockComponent, CounterComponent, StepCounterComponent, ExcerptPipe, "./stat.partial.html"],
})
export class SharedModule {}
