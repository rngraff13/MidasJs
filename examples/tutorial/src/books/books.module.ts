import { Module } from "@midasjs/core";
import { BookCardComponent } from "./book-card.component.js";
import { BookDetailPage } from "./book-detail.page.js";
import { BookListPage } from "./book-list.page.js";
import { BooksRouter } from "./books.router.js";
import { ConfirmRemoveBehavior } from "./confirm-remove.behavior.js";
import { StarsPipe } from "./stars.pipe.js";

/** Lazily loaded at /books. */
@Module({ router: BooksRouter, components: [BookListPage, BookDetailPage, BookCardComponent], pipes: [StarsPipe], partials: ["./status-badge.partial.html"], behaviors: [ConfirmRemoveBehavior] })
export class BooksModule {}
