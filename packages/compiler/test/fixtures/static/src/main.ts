import { Application } from "@midasjs/core";
import { SiteModule, SiteRoot } from "./site.js";

new Application(SiteModule).mount(SiteRoot, document.getElementById("root")!);
