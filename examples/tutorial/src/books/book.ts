/** Where a book is on the reading list. */
export type BookStatus = "want" | "reading" | "done";

/** @model */
export interface Book {
  id: string;
  title: string;
  author: string;
  status: BookStatus;
  /** 1 to 5 stars, once read. */
  rating: number | null;
  /** ISO date, e.g. "2026-11-20". */
  addedOn: string;
}
