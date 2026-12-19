# dart_bindgen site: plan

The public site for [dart_bindgen](https://github.com/codewithsam110g/dart_bindgen), served at
`dart-bindgen.ssrk.dev`. The generator repository's decisions D-39 and D-41 set the ground rules:

- This site uses dart_bindgen **only as a published npm package**, never the generator's source. It is an outside
  consumer, so it tests what users actually get.
- It is **fully static** and hosted on **Cloudflare** (static assets). Generation for visitors runs in their browser;
  anything that needs the Dart SDK is built ahead of time in this repository's CI.
- Ready-made, verified bindings for popular packages are built and published from here (D-41).

## Audience and job

Dart and Flutter web developers who want to call a JavaScript library (maps, 3D, charts, editors) from Dart with real
types instead of `dynamic`. The site's job: show in seconds that real TypeScript declarations become correct, typed
Dart, then get them to install it or try it on their own `.d.ts`.

## Pages

| Page | What it shows | Needs |
|---|---|---|
| Home `/` | What it does, the install command, one real declaration above the Dart it becomes, and an index of the other pages | Example outputs generated at build time by the published CLI |
| Examples `/examples` | Real h3-js, Leaflet and three.js declarations next to their Dart, both outputs, with a note on what to notice in each | Same |
| Packages `/packages` | A chart of Dart libraries per package and the full results table for the 26 real packages | Data from the generator repo's `docs/v2-real-packages.md` |
| Docs `/docs/*` | Overview, Get started (verified against @types/leaflet and @types/three), Choosing an output, How it works (pipeline diagram), TypeScript to Dart (ten constructs generated at build time), Coming from js_facade_gen, Command line, Library API (planned; replaced by a generated reference at 2.0.0), Known limitations | Facts from the generator repo's README and docs; construct outputs from the pinned CLI |
| Use cases `/use-cases` | Five situations dart_bindgen is built for, each with the output to use | Same |
| Generator `/generator` | Type a `.d.ts` and see the Dart and the diagnostics as you type; drop several files or a folder; or enter an npm package name and fetch its typings from a CDN; all in the browser | `dart_bindgen` 1.2.0 library API (`generate()` in a web worker) |
| Bindings `/bindings` | Ready-made, verifiable bindings for supported libraries; how they are distributed is being decided (replacing D-41) | Pending decision |
| Live demos `/demos` | Small Dart programs compiled with dart2js and dart2wasm that drive the real libraries in the page (Leaflet with an h3 grid, a three.js scene, marked) | CI with the Dart SDK |

Every page is its own static HTML document; there is no client-side routing.

**Phase 1 (now):** the pages above, and a Generator page that shows the examples until the generator runs (D-46: developed against a local build of dart_bindgen `dev`, deployed only with a published version).
**Phase 2 (with 2.0.0):** the working Generator.
**Phase 3:** Live demos (a fun and quirky subset of the supported libraries), built in CI. The bindings catalogue follows the distribution decision.
**Later, maybe:** an in-browser terminal (just-bash) running the real CLI against a virtual file system.

## Design

Grounded in the subject: two languages and the translation between them.

- **Colour.** Cool gallery light, not cream. The two code fields take their colour from the two languages: a deep
  TypeScript blue for input, a deep Dart teal for output. One interactive accent (teal). Dark mode keeps the same
  fields on a marine-ink page.

  | Token | Light | Dark |
  |---|---|---|
  | `--paper` | `#EEF3F6` | `#0B1620` |
  | `--surface` | `#E1EAF0` | `#12212D` |
  | `--ink` | `#0F2231` | `#E4EDF3` |
  | `--muted` | `#46596A` | `#9DB0BF` |
  | `--accent` | `#0A6F69` | `#4FD1C5` |
  | `--ts-field` | `#17406F` | `#143A63` |
  | `--dart-field` | `#0A4A46` | `#0B4C47` |

- **Type.** One family, **Recursive** (self-hosted, variable): its `MONO` axis gives prose, headings and code the same
  letters. Sizes: hero display, `2rem` headings, `1.0625rem` body, `0.875rem` small and code.
- **Motion.** No load animation (an earlier headline morph between monospace and proportional re-wrapped the lines and
  read as a glitch). The only motion is a short fade when a visitor switches examples, plus hover states.
- **Layout.** Home: centered headline and install command, then the interlinear pair (TypeScript field above Dart
  field), then a typographic index of the pages. Inner pages: a large left-aligned title, then content. Numbered steps
  appear only where the content is a real sequence.
- **Restraint.** The two code fields are the bold element and recur on every page; everything else is quiet. Visual
  additions carry real information only: the pipeline diagram, the packages chart. No eyebrow labels, badges, stat
  strips or card grids.

## Stack

Astro (static output) with no client framework for phase 1; Shiki highlighting done at build time with a custom
theme; Recursive via Fontsource; pnpm. Example outputs come from the pinned `dart_bindgen` devDependency, run as a
CLI by `scripts/generate-examples.mjs` before every dev and build run. Nothing on the page is hand-edited output.
