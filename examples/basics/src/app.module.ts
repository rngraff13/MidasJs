import { Module } from "@midasjs/core";
import { AppShellComponent } from "./app-shell.component.js";
import { AppComponent } from "./app.component.js";
import { AppRouter } from "./app.router.js";
import { HomePage } from "./home.page.js";
import { IslandsModule } from "./islands/islands.module.js";
import { LaunchPage } from "./launch.page.js";
import { LockedPage } from "./locked.page.js";
import { NotFoundPage } from "./not-found.page.js";
import { PlaygroundPage } from "./playground.page.js";
import { PricingPage } from "./pricing.page.js";
import { SessionService } from "./session.service.js";
import { SharedModule } from "./shared/shared.module.js";
import { SiteModule } from "./site/site.module.js";

@Module({
  components: [AppComponent, AppShellComponent, HomePage, PricingPage, LaunchPage, PlaygroundPage, LockedPage, NotFoundPage],
  services: [SessionService],
  imports: [SharedModule, IslandsModule, SiteModule],
  router: AppRouter,
})
export class AppModule {}
