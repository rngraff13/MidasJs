/** Blog content. In a real project this could come from files or an API at build time. */
/** @model */
export interface Post {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly published: string;
  readonly body: readonly string[];
}

export const POSTS: readonly Post[] = [
  {
    slug: "static-pages",
    title: "Static pages in a Midas app",
    summary: "Mark a route render: \"static\" and it becomes an HTML file at build time.",
    published: "2026-11-01",
    body: [
      "Static routes are rendered by running the application itself at build time.",
      "Each page describes its title and description with head(), and the build writes a sitemap.",
    ],
  },
  {
    slug: "islands",
    title: "Islands without hydration",
    summary: "Interactive components on static pages, mounted from small bundles.",
    published: "2026-11-08",
    body: [
      "An island is rendered into the HTML, then mounted in the browser as a small application.",
      "Its bundle contains its declaring module, so small island modules mean small bundles.",
    ],
  },
];
