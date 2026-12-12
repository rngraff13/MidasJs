# Releasing

## Before the first release

These are placeholders to fill in once:

- [ ] **npm account.** Create one at npmjs.com and turn on two-factor authentication (npm requires it to publish). Then run `npm login` in a terminal; it opens the browser to sign in. Check with `npm whoami`.
- [ ] **Node.js.** The release checks need a Node version the packages support (`^22.22.2 || ^24.15.0 || >=26`).
- [ ] **Order.** Push the GitHub repository before publishing to npm, so the npm pages' repository, homepage, and issues links work.
- [ ] **npm scope.** Create the `midasjs` organization on npmjs.com (free for public packages) to reserve the `@midasjs` scope. (`@midas` belongs to another user, which is why the packages use `@midasjs`.)
- [ ] **`create-midas`.** Confirm the unscoped name is available: `npm view create-midas`.
- [x] **Repository URL.** `packages/*/package.json` point to `github.com/rngraff13/MidasJs`.
- [ ] **Author.** Add an `author` field to each `packages/*/package.json` if you want one.
- [ ] **Documentation site.** In the repository settings, enable GitHub Pages with "GitHub Actions" as the source. `.github/workflows/pages.yml` builds `site/` under `/<repository>/` and publishes it.
- [ ] **Copyright holder.** `LICENSE` and `packages/*/LICENSE` say "Midas.js contributors"; change it if you prefer a person or organization.

Nothing in this repository publishes automatically: CI builds and tests only. Publishing is the manual step below.

## Every release

1. Update the versions (all four packages, their internal dependencies, `MIDAS_VERSION` in `packages/cli/src/templates.ts`, and `examples/basics/package.json`). Then run `npm install` to refresh the lockfile.
2. Add a `CHANGELOG.md` entry.
3. Run the checks:

   ```bash
   npm ci && npm run clean && npm run build && npm run typecheck && npm test
   npm run build -w examples/basics
   npx mds verify --root examples/basics
   ```

4. Run the smoke test. It packs the four packages, installs them into a fresh project outside the workspace (with no workspace links), and checks that it tests, verifies, builds, and renders static pages with an island. Monorepo tests cannot catch packaging problems; this test can. It found one before the first release: duplicated `@midasjs/core` instances during static rendering.

   ```bash
   npm run smoke            # add -- --offline to use only the npm cache
   ```

5. Review what each package will publish:

   ```bash
   npm pack --dry-run -w packages/core -w packages/compiler -w packages/cli -w packages/create-midas
   ```

6. Publish in dependency order. The `beta` dist-tag comes from each package's `publishConfig`.

   ```bash
   npm publish -w packages/core
   npm publish -w packages/compiler
   npm publish -w packages/cli
   npm publish -w packages/create-midas
   ```

7. Tag the release: `git tag v0.1.0-beta.0 && git push --tags`.
8. Smoke test from the registry: `npm create midas@beta smoke-test`, then `npm install`, `npm test`, `npm run build`, and `npx mds verify`.

For a stable release, remove `"tag": "beta"` from `publishConfig` so it becomes `latest`.
