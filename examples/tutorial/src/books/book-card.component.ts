import { Component, Input } from "@midasjs/core";
import type { Book } from "./book.js";

/** One book in a list. Presentational: it shows a book and links to it. */
@Component({ selector: "book-card", view: "./book-card.component.html" })
export class BookCardComponent {
  @Input() book!: Book;
}
