import { Guard, type CanActivate, type GuardResult } from "@midasjs/core";
import { SessionService } from "./session.service.js";

/** Protects the admin area. Runs before the admin module is even downloaded. */
@Guard()
export class UnlockedGuard implements CanActivate {
  constructor(private readonly session: SessionService) {}

  canActivate(): GuardResult {
    return this.session.unlocked || "/locked";
  }
}
