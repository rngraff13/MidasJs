import { Component, Guard, Input, Module, Navigation, Router, Service, type CanActivate, type GuardResult } from "@midasjs/core";

@Service()
export class SessionService {
  signedIn = false;
}

@Guard()
export class SignedInGuard implements CanActivate {
  constructor(private readonly session: SessionService) {}

  canActivate(): GuardResult {
    return this.session.signedIn || "/sign-in";
  }
}

@Component({ selector: "app-shell", view: "./shell.html" })
export class ShellComponent {
  constructor(readonly navigation: Navigation) {}
}

@Component({ selector: "home-page", view: "./page.html" })
export class HomeComponent {}

@Component({ selector: "user-page", view: "./page.html" })
export class UserComponent {
  @Input() id = "";
}

@Component({ selector: "settings-shell", view: "./settings.html" })
export class SettingsComponent {}

@Component({ selector: "security-page", view: "./page.html" })
export class SecurityComponent {}

@Component({ selector: "not-found", view: "./page.html" })
export class NotFoundComponent {}

@Router({
  routes: [
    { path: "", component: HomeComponent },
    { path: "users/:id", component: UserComponent },
    { path: "settings", component: SettingsComponent, children: [{ path: "security", component: SecurityComponent, guards: [SignedInGuard] }] },
    { path: "admin", guards: [SignedInGuard], load: () => import("./admin/admin.module.js") },
    { path: "**", component: NotFoundComponent },
  ],
})
export class AppRouter {}

@Module({
  components: [ShellComponent, HomeComponent, UserComponent, SettingsComponent, SecurityComponent, NotFoundComponent],
  services: [SessionService],
  router: AppRouter,
})
export class AppModule {}
