import { Module } from "@midasjs/core";
import { AppComponent } from "./app.component.js";
import { AppRouter } from "./app.router.js";
import { HomePage } from "./home.page.js";
import { NotFoundPage } from "./not-found.page.js";
import { AboutPage } from "./about.page.js";
import { TutorialPage } from "./tutorial.page.js";
import { ChapterPage } from "./chapter.page.js";
import { DemosModule } from "./demos/demos.module.js";
import { DocsService } from "./docs/docs.service.js";
import { GuidePage } from "./docs/guide.page.js";
import { ReferencePage } from "./docs/reference.page.js";
import { GuideIndexPage } from "./docs/guide-index.page.js";
import { ReferenceIndexPage } from "./docs/reference-index.page.js";

@Module({
  components: [AppComponent, HomePage, AboutPage, NotFoundPage, TutorialPage, ChapterPage, GuidePage, ReferencePage, GuideIndexPage, ReferenceIndexPage],
  services: [DocsService],
  router: AppRouter,
  partials: ["./sidebar.partial.html", "./docs/inlines.partial.html", "./docs/doc-list.partial.html"],
  imports: [DemosModule],
})
export class AppModule {}
