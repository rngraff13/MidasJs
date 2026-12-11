import { Service } from "@midasjs/core";
import type { User } from "./models/user.js";

@Service()
export class UserService {
  current(): User {
    return { name: "Ada", admin: true };
  }
}
