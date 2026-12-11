import { Service } from "@midasjs/core";
import { POSTS, type Post } from "./posts.js";

/** Reads blog posts. Asynchronous, as a data source usually is. */
@Service()
export class BlogService {
  async all(): Promise<readonly Post[]> {
    return POSTS;
  }

  async find(slug: string): Promise<Post | undefined> {
    return POSTS.find((post) => post.slug === slug);
  }
}
