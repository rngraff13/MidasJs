import { Router } from "@midasjs/core";
import { StatsPage } from "./stats.page.js";

@Router({ routes: [{ path: "", component: StatsPage }] })
export class StatsRouter {}
