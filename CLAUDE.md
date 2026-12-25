# CLAUDE.md: dart_bindgen-site

The public site for dart_bindgen: docs, an in-browser generator, live demos and the ready-made bindings.

## Source of truth

`docs/` is authoritative. Read `docs/decisions.md` (the decisions in force) before any change, and the parts of
`docs/architecture.md`, `docs/design.md` and `docs/demos.md` the work touches. A decision's reasons are in
`docs/decisions-log.md`, by ID. A bare `D-NN` is this repository's; "generator D-NN" is in the dart_bindgen repository
(D-05). Don't contradict a decision; propose a superseding one instead.

## Non-negotiables

- A push to `main` deploys. Work on `dev`; `main` moves only through the owner's merge (D-06).
- Never deploy a site or demo built with a local generator (generator D-46; `pnpm check:deploy`).
- A page says only what is true today, and claims no more for the bindings than generator D-56 allows (D-07).
- Generated examples are never edited by hand (D-09).
- Nothing a visitor types leaves the browser, and no demo loads anything from another host (D-11, D-12).
- The visual rules in `docs/design.md` (D-10). Never the `tanuh-design` skill.
- The repository is public: no local paths, host names or tokens.
- No commits by implementation agents. No AI attribution anywhere (D-04).

## Process

D3, per `docs/process.md`: docs first, then code. Brief-sized work goes to an implementer, which builds only what the
current brief in `docs/milestones/` lists and proposes everything else; small work the session does itself.

## Commands

```
pnpm generator:local           # build and install the generator from ../dartify (needed once in a fresh clone)
pnpm generator:published       # install the published generator instead
pnpm dev                       # http://localhost:4321
pnpm build                     # examples, site, text check
pnpm demos:build [id]          # needs the Dart SDK
pnpm demos:test                # the deploy guard's tests
node --test scripts/test-generator.mjs
pnpm build:deploy              # demos, site and the guard, as the deploy job runs it
```
