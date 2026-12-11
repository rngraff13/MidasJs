import { Router } from "@midasjs/core";
import { BookDetailPage } from "./book-detail.page.js";
import { BookListPage } from "./book-list.page.js";

@Router({ routes: [{ path: "", component: BookListPage }, { path: ":id", component: BookDetailPage }] })
export class BooksRouter {}
