import { Component, Input, Module } from "@midasjs/core";

@Component({ selector: "tally-counter", view: "./tally-counter.html" })
export class TallyCounter {
  @Input() start = 0;
}

@Module({ components: [TallyCounter], exports: [TallyCounter] })
export class WidgetsModule {}
