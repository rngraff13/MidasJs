import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import { BookService } from "../books/book.service.js";

@Page({ view: "./stats.page.html" })
export class StatsPage implements HasHead {
  constructor(readonly books: BookService) {}

  count(status: "want" | "reading" | "done"): number {
    return this.books.withStatus(status).length;
  }

  head(): HeadDefinition {
    return { title: "Statistics | Reading List" };
  }
}
