import { Module } from "@midasjs/core";
import { BadgeComponent } from "./badge.component.js";

@Module({
  components: [BadgeComponent],
  partials: ["./tag.partial.html"],
  exports: [BadgeComponent, "./tag.partial.html"],
})
export class SharedModule {}
