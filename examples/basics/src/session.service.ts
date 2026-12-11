import { Service } from "@midasjs/core";

/** Application-wide session state, provided by AppModule. */
@Service()
export class SessionService {
  unlocked = false;

  toggle(): void {
    this.unlocked = !this.unlocked;
  }
}
