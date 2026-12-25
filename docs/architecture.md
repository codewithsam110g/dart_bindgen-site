# Architecture

*Decisions: D-05 to D-15, and the generator's D-39, D-46, D-47, D-52 and D-56. This page describes the system as it is meant to
be; where the code differs, it is listed at the bottom.*

## Purpose and scope

The public site for [dart_bindgen](https://github.com/codewithsam110g/dart_bindgen). It is for Dart and Flutter web
developers who want to call a JavaScript library with real types instead of `dynamic`. It shows in seconds that real
TypeScript declarations become correct, typed Dart, and then gets them to install the generator, try it, or install
ready-made bindings. It does not contain the generator's source and has no server.

## Pages

| Page | What it shows |
|---|---|
| Home `/` | What it does, the install command, one real declaration above the Dart it becomes, an index of the pages |
| Docs `/docs/*` | Get started, choosing an output, how it works, TypeScript to Dart, js_facade_gen, command line, library API, limitations, inside the compiler |
| Examples `/examples` | Real h3-js, Leaflet and three.js declarations beside their Dart, in both outputs |
| Use cases `/use-cases` | Situations dart_bindgen is built for, each with the output to use |
| Compatibility `/compatibility` | The results for the 26 packages the generator is tested on |
| Generator `/generator` | dart_bindgen in the browser: type, drop files, or fetch an npm package |
| Demos `/demos` | Dart programs that drive real libraries in the page, with their source |
| Bindings `/bindings` | The ready-made packages, how to install and how to check them |

## Components

| Component | Responsibility | Depends on | Must not depend on |
|---|---|---|---|
| `src/pages/`, `layouts/`, `components/` | The static pages (D-08) | `src/data/` | A client framework |
| `scripts/generate-examples.mjs` | Every generated example, before each dev and build run (D-09) | The installed `dart_bindgen` | Hand-edited Dart |
| `src/scripts/generator/`, `generator.worker.ts` | The Generator page (D-11) | `dart_bindgen` in a web worker | A server |
| `demos/`, `scripts/build-demos.mjs`, `src/scripts/demos/run.ts` | The demos: sources, build, loader ([demos.md](demos.md)) | The Dart SDK at build time | A CDN (D-12) |
| `scripts/use-local-generator.mjs` | Which generator is installed, recorded in `src/data/generator-source.json` | npm, or a local checkout | |
| `scripts/generate-bindings-data.mjs`, `copy-pub-index.mjs` | The Bindings page's data; the package index at `/pub` | The bindings repository | |
| `scripts/check-deployable.mjs`, `check-text.mjs` | What stops a wrong deploy or broken text | `dist/` | |
| `.github/workflows/` | `check` on `dev`, `deploy` on `main` (D-06, D-15) | Pinned actions | A local generator, in `deploy` |

## Flow of a deploy

1. The owner merges `dev` into `main` (D-06).
2. One job installs pinned tools, builds the demos and the site, and runs the guard and the browser checks (D-15).
3. It adds the package index from the bindings repository's `pub-index` branch as `/pub` (generator D-52).
4. It uploads the finished files to Cloudflare as static assets.

## Invariants

- A site or demo built with a local generator is never deployed: `scripts/check-deployable.mjs`, thirteen tests in
  `scripts/test-demos.mjs` (generator D-46).
- No generated example is edited by hand (D-09).
- No page or demo makes a request outside the site, except the Generator's npm mode (D-11, D-12):
  `scripts/demos-e2e.mjs` checks the demos.
- Every demo stays within its budget: the demo build and the guard (D-14).

## Known gaps

- Nothing is deployed yet. The deploy workflow (`.github/workflows/deploy.yml`) has not run.
- The site runs on a local generator build until 2.0.0 is on npm.
