---
title: Static pages and SEO
summary: Render public routes to HTML at build time, with data-driven pages, islands, a sitemap, and deployment.
---

A Midas project can contain both a public site and an app. Routes marked `render: "static"` are rendered to HTML files at build time, for search engines and fast first loads. Everything else stays a single-page app.

```ts
{ path: "", component: HomePage, render: "static" },
{ path: "pricing", component: PricingPage, render: "static" },
{ path: "app", load: () => import("./app/app.module.js") },
```

`render: "static"` applies to the route and everything under it, including lazily loaded modules. Static routes cannot have guards: a static file is public.

Enable the build step in the Vite plugin:

```ts
plugins: [midas({ static: { siteUrl: "https://example.com" } })]
```

`vite build` then runs your app once per static URL, waits for data to load, and writes the HTML. `vite dev` is unchanged: static routes behave like any other route.

## Data-driven pages

A static route with parameters needs to know which values to render. The page lists them with a static `paths()` method:

```ts
@Page({ view: "./post.page.html" })
export class PostPage implements HasHead, OnInit {
  static paths(): RouteParams[] {
    return POSTS.map((post) => ({ slug: post.slug }));
  }

  @Input() slug = "";
  post?: Post;

  constructor(private readonly blog: BlogService) {}

  async onInit() {
    this.post = await this.blog.find(this.slug);
  }

  head(): HeadDefinition {
    return { title: this.post?.title, description: this.post?.summary, canonical: `/blog/${this.slug}` };
  }
}
```

`paths()` may be `async`, so it can read files or call an API. This site's tutorial, guide, and reference pages are rendered this way.

## Islands

Static pages ship no application JavaScript. For interactive pieces, mark a component element as an **island**:

```html
<signup-form island plan="pro"></signup-form>
```

The island is rendered into the HTML, then mounted in the browser as a small app from its own bundle. Inputs must be serializable as JSON, and islands cannot have output bindings. An island's bundle contains its declaring module, so keep island components in a small module.

## Layouts

Static pages use layouts like any route: a parent route whose component has a `<router-outlet>`. Public pages and the app can have different layouts, or a page can have none. Share markup such as headers and footers with [partial views](/guide/composition).

## What the build writes

| File | Contents |
|---|---|
| `dist/<path>/index.html` | Each static page |
| `dist/404.html` | The root `**` route, when it is static |
| `dist/sitemap.xml`, `dist/robots.txt` | Indexable static pages (needs `siteUrl`) |
| `dist/spa.html` | The app shell, when `/` is static: point your host's fallback for app URLs here |

The build also reports SEO problems: missing titles or descriptions, duplicate titles, and pages without exactly one `<h1>`.

## Deploying under a subpath

For a GitHub Pages project site (`owner.github.io/repo/`), set Vite's `base` to `/repo/`. Links, static pages, the sitemap, and canonical URLs include it. This documentation site deploys exactly this way; see its `.github/workflows/pages.yml`.
