import { Page } from "@midasjs/core";
import { SessionService } from "./session.service.js";

@Page({ view: "./locked.page.html" })
export class LockedPage {
  constructor(readonly session: SessionService) {}
}
