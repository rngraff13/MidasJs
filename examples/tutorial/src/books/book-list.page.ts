import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import type { BookStatus } from "./book.js";
import { BookService } from "./book.service.js";

@Page({ view: "./book-list.page.html" })
export class BookListPage implements HasHead {
  readonly filters: readonly (BookStatus | "all")[] = ["all", "want", "reading", "done"];
  filter: BookStatus | "all" = "all";
  title = "";
  author = "";

  constructor(readonly books: BookService) {}

  get canAdd(): boolean {
    return this.title.trim() !== "" && this.author.trim() !== "";
  }

  add(): void {
    if (this.canAdd) {
      this.books.add(this.title, this.author);
      this.title = "";
      this.author = "";
    }
  }

  head(): HeadDefinition {
    return { title: "Books | Reading List" };
  }
}
