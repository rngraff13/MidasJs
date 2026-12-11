import {
  Component,
  Guard,
  Input,
  Module,
  Navigation,
  Page,
  Router,
  Service,
  type CanActivate,
  type HasHead,
  type HeadDefinition,
  type OnInit,
  type RouteParams,
} from "@midasjs/core";

@Service()
export class ArticleService {
  async find(slug: string): Promise<string> {
    await Promise.resolve();
    return `Article ${slug}`;
  }
}

@Guard()
export class AlwaysGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}

@Component({ selector: "site-root", view: "./site-root.html" })
export class SiteRoot implements HasHead {
  constructor(readonly navigation: Navigation) {}
  head(): HeadDefinition {
    return { title: "Site", meta: { "og:site_name": "Site" }, structuredData: { "@type": "WebSite" } };
  }
}

@Component({ selector: "like-button", view: "./like-button.html" })
export class LikeButton {
  @Input() label = "Like";
  @Input() handler: unknown = null;
  count = 0;
}

@Page({ view: "./page.html" })
export class HomePage implements HasHead {
  readonly title = "Home";
  head(): HeadDefinition {
    return { title: "Home | Site", description: "Welcome", canonical: "/" };
  }
}

@Page({ view: "./island-page.html" })
export class IslandPage {
  readonly title = "Islands";
}

@Page({ view: "./bad-island-page.html" })
export class BadIslandPage {
  readonly title = "Bad";
  readonly fn = () => 1;
}

@Page({ selector: "article-view", view: "./article.html" })
export class ArticlePage implements HasHead, OnInit {
  static paths(): RouteParams[] {
    return [{ slug: "one" }, { slug: "two words" }];
  }

  @Input() slug = "";
  title = "";

  constructor(private readonly articles: ArticleService) {}

  async onInit(): Promise<void> {
    this.title = await this.articles.find(this.slug);
  }

  head(): HeadDefinition {
    return { title: this.title || null, robots: this.slug === "two words" ? "noindex" : null, structuredData: { "@type": "Article" } };
  }
}

@Page({ view: "./page.html" })
export class PlainPage {
  readonly title = "Plain";
}

@Page({ view: "./page.html" })
export class NotFoundPage {
  readonly title = "Not found";
}

@Component({ selector: "page-placer", view: "./page-placer.html" })
export class PagePlacer {}

@Router({
  routes: [
    { path: "", component: HomePage, render: "static" },
    { path: "islands", component: IslandPage, render: "static" },
    { path: "bad", component: BadIslandPage },
    { path: "articles/:slug", component: ArticlePage, render: "static" },
    { path: "docs", render: "static", load: () => import("./docs/docs.module.js") },
    { path: "app", component: PlainPage },
    { path: "app/:id", component: PlainPage },
    { path: "placer", component: PagePlacer },
    { path: "**", component: NotFoundPage, render: "static" },
  ],
})
export class SiteRouter {}

@Module({ components: [LikeButton], exports: [LikeButton] })
export class WidgetsModule {}

@Module({
  components: [SiteRoot, HomePage, IslandPage, BadIslandPage, ArticlePage, PlainPage, NotFoundPage, PagePlacer],
  services: [ArticleService],
  imports: [WidgetsModule],
  router: SiteRouter,
})
export class SiteModule {}

// ---- invalid plans ----------------------------------------------------------

@Page({ view: "./page.html" })
export class ParamPage {
  @Input() id = "";
  readonly title = "Param";
}

@Router({ routes: [{ path: "items/:id", component: ParamPage, render: "static" }] })
export class MissingPathsRouter {}

@Module({ components: [ParamPage], router: MissingPathsRouter })
export class MissingPathsModule {}

@Router({ routes: [{ path: "private", guards: [AlwaysGuard], children: [{ path: "", component: PlainPage, render: "static" }] }] })
export class GuardedRouter {}

@Module({ components: [PlainPage], router: GuardedRouter })
export class GuardedModule {}

// ---- layouts: two `path: ""` groups with different layouts, and a page with none

@Component({ selector: "layout-root", view: "./outlet.html" })
export class LayoutRoot {}

@Component({ selector: "marketing-layout", view: "./marketing-layout.html" })
export class MarketingLayout {}

@Component({ selector: "workspace-layout", view: "./workspace-layout.html" })
export class WorkspaceLayout {}

@Page({ view: "./page.html" })
export class AboutPage {
  readonly title = "About";
}

@Page({ view: "./page.html" })
export class WorkspacePage {
  readonly title = "Workspace";
}

@Page({ view: "./page.html" })
export class SoloPage {
  readonly title = "Solo";
}

@Router({
  routes: [
    { path: "", component: MarketingLayout, render: "static", children: [{ path: "about", component: AboutPage }] },
    { path: "solo", component: SoloPage, render: "static" },
    { path: "", component: WorkspaceLayout, children: [{ path: "workspace", component: WorkspacePage }] },
  ],
})
export class LayoutRouter {}

@Module({ components: [LayoutRoot, MarketingLayout, WorkspaceLayout, AboutPage, WorkspacePage, SoloPage], router: LayoutRouter })
export class LayoutModule {}
