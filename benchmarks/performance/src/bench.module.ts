import { Module } from "@midasjs/core";
import { TableComponent } from "./table.component.js";

@Module({ components: [TableComponent] })
export class BenchModule {}
