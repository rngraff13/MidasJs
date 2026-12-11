import { Module, Router } from "@midasjs/core";
import { SharedModule } from "../shared/shared.module.js";
import { BlogIndexPage } from "./blog-index.page.js";
import { BlogPostPage } from "./blog-post.page.js";
import { BlogService } from "./blog.service.js";

@Router({
  routes: [
    { path: "", component: BlogIndexPage },
    { path: ":slug", component: BlogPostPage },
  ],
})
export class BlogRouter {}

/** Lazily loaded at /blog. The route that loads it is static, so every blog route is too. */
@Module({ components: [BlogIndexPage, BlogPostPage], services: [BlogService], imports: [SharedModule], router: BlogRouter })
export class BlogModule {}
