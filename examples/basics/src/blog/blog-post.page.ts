import { Input, Page, type HasHead, type HeadDefinition, type OnInit, type RouteParams } from "@midasjs/core";
import { BlogService } from "./blog.service.js";
import { POSTS, type Post } from "./posts.js";

@Page({ view: "./blog-post.page.html" })
export class BlogPostPage implements HasHead, OnInit {
  /** The `:slug` values rendered at build time. */
  static paths(): RouteParams[] {
    return POSTS.map((post) => ({ slug: post.slug }));
  }

  @Input() slug = "";
  post: Post | undefined;

  constructor(private readonly blog: BlogService) {}

  async onInit(): Promise<void> {
    this.post = await this.blog.find(this.slug);
  }

  head(): HeadDefinition {
    const post = this.post;
    return {
      title: post ? `${post.title} | Midas Basics` : "Post not found",
      description: post?.summary,
      canonical: `/blog/${this.slug}`,
      meta: { "og:type": "article" },
      structuredData: post
        ? { "@context": "https://schema.org", "@type": "BlogPosting", headline: post.title, datePublished: post.published }
        : null,
    };
  }
}
