import { expect, it } from "vitest";
import { UserService } from "./user.service.js";

it("lists users", () => expect(new UserService().names).toHaveLength(2));
