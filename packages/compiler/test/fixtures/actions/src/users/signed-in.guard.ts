import { Guard, type CanActivate } from "@midasjs/core";

@Guard()
export class SignedInGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}
