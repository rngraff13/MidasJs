import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import { BookService } from "./books/book.service.js";

@Page({ view: "./home.page.html" })
export class HomePage implements HasHead {
  constructor(readonly books: BookService) {}

  head(): HeadDefinition {
    return { title: "Reading List" };
  }
}
