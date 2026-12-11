import { Module } from "@midasjs/core";
import { SiteLayoutComponent } from "./site-layout.component.js";

/** Public-site layout and shared marketing markup. */
@Module({
  components: [SiteLayoutComponent],
  partials: ["./site-header.partial.html", "./site-footer.partial.html"],
  exports: [SiteLayoutComponent, "./site-header.partial.html", "./site-footer.partial.html"],
})
export class SiteModule {}
