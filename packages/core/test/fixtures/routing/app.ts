import {
  Component,
  Guard,
  Input,
  Module,
  Navigation,
  Router,
  Service,
  type CanActivate,
  type GuardResult,
  type NavigationContext,
} from "@midasjs/core";

@Service()
export class SessionService {
  signedIn = false;
  readonly log: string[] = [];
}

@Guard()
export class SignedInGuard implements CanActivate {
  constructor(private readonly session: SessionService) {}

  canActivate(context: NavigationContext): GuardResult {
    this.session.log.push(`guard ${context.url}`);
    return this.session.signedIn || "/sign-in";
  }
}

@Guard()
export class BlockGuard implements CanActivate {
  async canActivate(): Promise<GuardResult> {
    await Promise.resolve();
    return false;
  }
}

@Component({ selector: "shell-root", view: "./shell.html" })
export class ShellComponent {
  constructor(readonly navigation: Navigation) {}
}

@Component({ selector: "home-page", view: "./page.html" })
export class HomeComponent {
  readonly title = "home";
}

@Component({ selector: "sign-in-page", view: "./page.html" })
export class SignInComponent {
  readonly title = "sign-in";
}

@Component({ selector: "not-found-page", view: "./page.html" })
export class NotFoundComponent {
  readonly title = "not-found";
}

let userInstances = 0;

@Component({ selector: "user-page", view: "./user.html" })
export class UserComponent {
  @Input() id = "";
  readonly instance = ++userInstances;
}

@Component({ selector: "settings-shell", view: "./settings-shell.html" })
export class SettingsShellComponent {}

@Component({ selector: "profile-settings", view: "./page.html" })
export class ProfileSettingsComponent {
  readonly title = "profile";
}

@Component({ selector: "security-settings", view: "./page.html" })
export class SecuritySettingsComponent {
  readonly title = "security";
}

@Router({
  routes: [
    { path: "", component: HomeComponent },
    { path: "users/:id", component: UserComponent },
    { path: "sign-in", component: SignInComponent },
    {
      path: "settings",
      component: SettingsShellComponent,
      children: [
        { path: "", component: ProfileSettingsComponent },
        { path: "security", component: SecuritySettingsComponent, guards: [SignedInGuard] },
      ],
    },
    { path: "admin", guards: [SignedInGuard], load: () => import("./admin/admin.module.js") },
    { path: "blocked", component: HomeComponent, guards: [BlockGuard] },
    { path: "**", component: NotFoundComponent },
  ],
})
export class AppRouter {}

@Module({
  components: [
    ShellComponent,
    HomeComponent,
    SignInComponent,
    NotFoundComponent,
    UserComponent,
    SettingsShellComponent,
    ProfileSettingsComponent,
    SecuritySettingsComponent,
  ],
  services: [SessionService],
  router: AppRouter,
})
export class AppModule {}
