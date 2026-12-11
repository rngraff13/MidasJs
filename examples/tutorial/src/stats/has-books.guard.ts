import { Guard, type CanActivate, type GuardResult } from "@midasjs/core";
import { BookService } from "../books/book.service.js";

/** Statistics need books: with an empty list, send the reader to add some. */
@Guard()
export class HasBooksGuard implements CanActivate {
  constructor(private readonly books: BookService) {}

  canActivate(): GuardResult {
    return this.books.all().length > 0 || "/books";
  }
}
