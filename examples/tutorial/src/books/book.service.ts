import { Service } from "@midasjs/core";
import type { Book, BookStatus } from "./book.js";

/**
 * The reading list. Registered in AppModule, so the lazily loaded Books and
 * Stats modules share one instance.
 */
@Service()
export class BookService {
  private nextId = 4;
  private books: Book[] = [
    { id: "1", title: "The Pragmatic Programmer", author: "Hunt & Thomas", status: "done", rating: 5, addedOn: "2026-10-02" },
    { id: "2", title: "Designing Data-Intensive Applications", author: "Martin Kleppmann", status: "reading", rating: null, addedOn: "2026-11-01" },
    { id: "3", title: "A Philosophy of Software Design", author: "John Ousterhout", status: "want", rating: null, addedOn: "2026-11-20" },
  ];

  all(): readonly Book[] {
    return this.books;
  }

  withStatus(status: BookStatus | "all"): readonly Book[] {
    return status === "all" ? this.books : this.books.filter((book) => book.status === status);
  }

  find(id: string): Book | undefined {
    return this.books.find((book) => book.id === id);
  }

  add(title: string, author: string, today = new Date().toISOString().slice(0, 10)): Book {
    const book: Book = { id: String(this.nextId++), title: title.trim(), author: author.trim(), status: "want", rating: null, addedOn: today };
    this.books = [...this.books, book];
    return book;
  }

  setStatus(book: Book, status: BookStatus): void {
    book.status = status;
    if (status !== "done") {
      book.rating = null;
    }
  }

  rate(book: Book, rating: number): void {
    book.status = "done";
    book.rating = Math.min(5, Math.max(1, Math.round(rating)));
  }

  remove(book: Book): void {
    this.books = this.books.filter((candidate) => candidate !== book);
  }

  /** Average rating of finished books, or null when none are rated. */
  averageRating(): number | null {
    const rated = this.books.filter((book) => book.rating !== null);
    return rated.length ? rated.reduce((sum, book) => sum + book.rating!, 0) / rated.length : null;
  }
}
