import { Page, type HasHead, type HeadDefinition, type OnInit } from "@midasjs/core";
import { BlogService } from "./blog.service.js";
import type { Post } from "./posts.js";

@Page({ view: "./blog-index.page.html" })
export class BlogIndexPage implements HasHead, OnInit {
  posts: readonly Post[] = [];

  constructor(private readonly blog: BlogService) {}

  async onInit(): Promise<void> {
    this.posts = await this.blog.all();
  }

  head(): HeadDefinition {
    return { title: "Blog | Midas Basics", description: "Notes on building with Midas.js.", canonical: "/blog" };
  }
}
