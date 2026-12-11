import { Input, Navigation, Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import type { Book, BookStatus } from "./book.js";
import { BookService } from "./book.service.js";
import { ConfirmRemoveBehavior } from "./confirm-remove.behavior.js";

@Page({ view: "./book-detail.page.html" })
export class BookDetailPage implements HasHead {
  /** The `:id` route parameter. */
  @Input() id = "";

  readonly statuses: readonly BookStatus[] = ["want", "reading", "done"];

  constructor(
    readonly books: BookService,
    private readonly navigation: Navigation,
    readonly remove: ConfirmRemoveBehavior,
  ) {
    remove.label = "Remove from list";
    remove.confirmed.subscribe(() => {
      if (this.book) {
        this.books.remove(this.book);
      }
      void this.navigation.navigate("/books");
    });
  }

  get book(): Book | undefined {
    return this.books.find(this.id);
  }

  head(): HeadDefinition {
    return { title: `${this.book?.title ?? "Book not found"} | Reading List` };
  }
}
