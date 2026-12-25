# SITE-1 brief: the site is ready for 2.0.0

*Written before this repository had its own decisions: a bare D-NN here is a decision of the generator repository (D-05).*

**Status:** Done (2026-12-25)
**Implementer:** Sonnet 5.6, medium effort, as its own thread.
**Branch:** `dev` in this repository, in the main checkout.
**Decisions (generator repository, `docs/decisions-log.md`):** D-39, D-43, D-46, D-47, D-52, D-54, **D-56**, D-57, D-58,
D-59, D-60.
**Read first:** `docs/architecture.md`, `docs/design.md`, `docs/demos.md` (then `docs/plan.md`) (the design rules, the deploy job design, the D-46 guard), `README.md`, this brief. In the
generator repository: the decisions above, `README.md` ("Upgrading to 2.0.0", "Use as a library", the CLI help),
`CHANGELOG.md` Unreleased. In the bindings repository: `README.md`, `docs/design.md`, `libraries/`.

## Outcome

Every page is true for 2.0.0 on the day it is released, visitors can find and verify the ready-made bindings, and one
workflow builds, checks and deploys the site once Cloudflare access exists.

## Phase A: pages

| ID | Item |
|----|------|
| S1-1 | **Bindings page, `/bindings`,** in the main navigation. The 22 libraries: package name, npm package and version, licence, a link to its config. How to install (`dart pub add` with the `hosted` URL `https://dart-bindgen.ssrk.dev/pub`) and how to check a package. Say exactly what D-56 allows and no more: when installs must repeat, use `dart pub get --enforce-lockfile`; the independent proof is `gh attestation verify`; a plain `dart pub get` can accept a changed archive whose index entry was changed too. Which libraries are left out and why (maplibre-gl, highlight.js, lodash) in one short paragraph. |
| S1-2 | **Its data is generated,** by a script that reads the bindings repository's configs (default `../dart_bindgen-bindings`) and writes one file under `src/data/` with that repository's commit. One field there says whether packages are released. While it is false the page says plainly that the packages come with 2.0.0 and cannot be installed yet. |
| S1-3 | **Docs for 2.0.0.** An "Upgrading to 2.0.0" page from the generator README's section. Literal overload names (D-57) in "TypeScript to Dart", with the case where a number stays. `--root-is-default` (D-58) in "Command line" and `rootIsDefault` in "Library API", and when a library needs it. "Library API" checked against the generator's real exports in `src/api/`. "Known limitations" checked against the generator's README and open issues: remove what 2.0.0 fixed, add what is new (pnpm output paths RS-30, nested default exports I-21). |
| S1-4 | **Stale text.** Read every page and fix what is no longer true, for example "More demos are planned" on `/demos`, "The site's generator will run on it" and "what is planned" on `/use-cases`, "planned" on `/compatibility`. Compatibility says which packages also have a runtime test. The home page's index lists Demos, Generator and Bindings. |

Write in the site's own voice with the `write-like-me` skill: point first, plain words, no filler, no em dashes. Use the
`frontend-design` and `gemini-frontend-design` skills for the new page, inside the rules of `docs/architecture.md`, `docs/design.md`, `docs/demos.md` (then `docs/plan.md`) (no card
grids, badges or stat strips). Never the `tanuh-design` skill.

## Phase B: workflows

| ID | Item |
|----|------|
| S1-5 | **`check` workflow** for pushes to `dev` and pull requests: install, unit tests, `pnpm build`, the demo guard's tests. While `package.json` points at a local generator build, CI cannot install it. Solve that without weakening D-46, and say how. |
| S1-6 | **`deploy` workflow** for pushes to `main` and manual runs, as designed in `docs/architecture.md`, `docs/design.md`, `docs/demos.md` (then `docs/plan.md`): pinned Node, pnpm and Dart; `pnpm build:deploy` with the D-46 guard; `scripts/demos-e2e.mjs` against the built site; the `dart pub` index from the bindings repository's `pub-index` branch copied to `dist/pub`, failing if it is missing; then an upload to Cloudflare as static assets with a pinned `wrangler` and a `wrangler.jsonc`. Secrets by name only (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`). Actions pinned by commit SHA, read-only default permissions, no untrusted input in shell. |
| S1-7 | **Setup notes** in `README.md`: exactly what the owner has to create in Cloudflare and GitHub (token permissions, secrets, the custom domain), step by step. |

## Non-goals (binding)

- Deploying, pushing, running a workflow, creating any account, secret or DNS record.
- Switching to a published generator (2.0.0 is not on npm), `docs/architecture.md`, `docs/design.md`, `docs/demos.md` (then `docs/plan.md`) and the rest of `docs/` (the planner is
  moving them to D3 at the same time), the demos' code.
- No git operations that change state; the planner commits.

## Acceptance

1. `pnpm build` (with the text check), `scripts/test-demos.mjs` and `scripts/test-generator.mjs` pass.
2. Every claim on a new or changed page has its source in the report (file and line in the generator or bindings
   repository, or a command you ran). Commands shown on a page were run, except the ones that need the release.
3. The new page and every changed page checked in headless Chrome at 1440 and 390 px, light and dark: no sideways
   scroll, no console errors.
4. Both workflow files parse and their shell steps were run locally as far as possible; the report lists what only a
   real run can show.

## Planner rulings

**2026-12-25, review of the report (Sonnet 5.6).** Accepted. Planner checks: the Bindings page claims no more than generator
D-56 allows; both workflows (read-only token, secrets only in the upload step, the generator check before install); the
conformance counts (64 and 19) against the generator's ledger. Its deviation stands: four libraries are left out, not
three (`@types/google.maps`). Its proposal was taken: the index copy also fails while the page says the packages are not
released. The deploy depends on the bindings release on purpose: the site goes live once, with everything on it working.
Unproven until a real run: the runner's Chrome with the 3D and sound demos, the Cloudflare token's permissions, the
custom domain and the content types it serves.
