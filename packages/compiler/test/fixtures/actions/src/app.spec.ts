import { expect, it } from "vitest";
import { AppModule } from "./app.module.js";

it("declares the app", () => expect(AppModule).toBeDefined());
