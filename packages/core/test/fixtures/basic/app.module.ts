import { Module } from "@midasjs/core";
import { AppComponent } from "./app.component.js";
import { CounterComponent } from "./counter.component.js";
import { LogService } from "./log.service.js";

@Module({
  components: [AppComponent, CounterComponent],
  services: [LogService],
})
export class AppModule {}
