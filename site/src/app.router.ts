import { Router } from "@midasjs/core";
import { HomePage } from "./home.page.js";
import { NotFoundPage } from "./not-found.page.js";
import { AboutPage } from "./about.page.js";
import { TutorialPage } from "./tutorial.page.js";
import { ChapterPage } from "./chapter.page.js";
import { GuidePage } from "./docs/guide.page.js";
import { ReferencePage } from "./docs/reference.page.js";
import { GuideIndexPage } from "./docs/guide-index.page.js";
import { ReferenceIndexPage } from "./docs/reference-index.page.js";

@Router({
  routes: [
    { path: "", component: HomePage, render: "static" },
    { path: "about", component: AboutPage, render: "static" },
    { path: "tutorial", component: TutorialPage, render: "static" },
    { path: "tutorial/:slug", component: ChapterPage, render: "static" },
    { path: "guide/:slug", component: GuidePage, render: "static" },
    { path: "reference/:slug", component: ReferencePage, render: "static" },
    { path: "guide", component: GuideIndexPage, render: "static" },
    { path: "reference", component: ReferenceIndexPage, render: "static" },
    { path: "**", component: NotFoundPage, render: "static" },
  ],
})
export class AppRouter {}
