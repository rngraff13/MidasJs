import { describe, expect, it } from "vitest";
import { BookService } from "./book.service.js";

describe("BookService", () => {
  it("adds books to the want list", () => {
    const books = new BookService();
    const book = books.add("  Refactoring ", "Martin Fowler", "2026-12-01");
    expect(book).toMatchObject({ title: "Refactoring", status: "want", rating: null, addedOn: "2026-12-01" });
    expect(books.withStatus("want")).toContain(book);
  });

  it("rating a book finishes it, and un-finishing clears the rating", () => {
    const books = new BookService();
    const book = books.find("3")!;
    books.rate(book, 4.4);
    expect(book).toMatchObject({ status: "done", rating: 4 });
    books.setStatus(book, "reading");
    expect(book.rating).toBeNull();
  });

  it("averages the ratings of rated books", () => {
    const books = new BookService();
    books.rate(books.find("2")!, 3);
    expect(books.averageRating()).toBe(4);
  });
});
