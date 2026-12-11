import { Component, Input, Module, Page, Router, type HasHead, type HeadDefinition, type RouteParams } from "@midasjs/core";
import { WidgetsModule } from "./widgets.js";

@Component({ selector: "site-root", view: "./root.html" })
export class SiteRoot implements HasHead {
  head(): HeadDefinition {
    return { title: "Site" };
  }
}

@Page({ view: "./home.page.html" })
export class HomePage implements HasHead {
  head(): HeadDefinition {
    return { title: "Home", description: "The home page", canonical: "/" };
  }
}

@Page({ view: "./post.page.html" })
export class PostPage implements HasHead {
  static paths(): RouteParams[] {
    return [{ slug: "a" }, { slug: "b" }];
  }

  @Input() slug = "";

  head(): HeadDefinition {
    return { title: `Post ${this.slug}`, description: `About ${this.slug}`, canonical: `/posts/${this.slug}` };
  }
}

@Component({ selector: "app-layout", view: "./root.html" })
export class AppLayout {}

@Page({ view: "./app.page.html" })
export class AppPage {
  @Input() id = "";
}

@Page({ view: "./not-found.page.html" })
export class NotFoundPage implements HasHead {
  head(): HeadDefinition {
    return { title: "Not found", robots: "noindex" };
  }
}

@Router({
  routes: [
    { path: "", component: HomePage, render: "static" },
    { path: "posts/:slug", component: PostPage, render: "static" },
    { path: "docs", render: "static", load: () => import("./docs/docs.module.js") },
    // A second `path: ""` group (a layout) is reachable: groups fall through when no child matches.
    { path: "", component: AppLayout, children: [{ path: "app", component: AppPage }, { path: "app/:id", component: AppPage }] },
    { path: "**", component: NotFoundPage, render: "static" },
  ],
})
export class SiteRouter {}

@Module({
  components: [SiteRoot, AppLayout, HomePage, PostPage, AppPage, NotFoundPage],
  imports: [WidgetsModule],
  router: SiteRouter,
})
export class SiteModule {}
