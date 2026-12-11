import { Module } from "@midasjs/core";
import { BadgeComponent } from "./badge.component.js";

@Module({ components: [BadgeComponent], exports: [BadgeComponent] })
export class SharedModule {}
