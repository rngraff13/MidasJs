import { Module } from "@midasjs/core";
import { StatsPage } from "./stats.page.js";
import { StatsRouter } from "./stats.router.js";

/** Lazily loaded at /stats. */
@Module({ router: StatsRouter, components: [StatsPage] })
export class StatsModule {}
