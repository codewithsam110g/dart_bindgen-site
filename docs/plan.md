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
| Live demos `/demos` | An index, and a page per demo: a small Dart program compiled with dart2wasm (dart2js as the fallback) that drives a real library in the page, with its source shown beside it (see Live demos below) | The Dart SDK in the deploy job; `pnpm demos:build` |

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

## Live demos

Small Dart programs that call real JavaScript libraries in the visitor's browser through generated `dart:js_interop`
bindings, with the Dart source shown next to the running program. The owner chose four kinds for the first set, each
fun and a little quirky rather than a tour of features: physics and drawing, maps and charts, sound, and 3D and games.

**Where it stands (brief DEMO-1, phases A and B).** The pipeline below is built and all eight demos of the list run on
it, each under both compilers, in headless Chrome. Nothing here is deployed (D-46).

### How a demo is laid out

```
demos/<id>/
  demo.json         what the page prints and the build needs: libraries, typings, bindings packages, data
                    files, compilers, size budgets, text
  pubspec.yaml      the Dart program's packages; the bindings are hosted dependencies (see 1)
  web/main.dart     the program that is compiled, and the file the page shows, unedited
  stage.html        the demo's own controls and the element the program draws into
  stage.css         the colours the program reads from the page, and the demo's layout
  check.mjs         the browser checks (scripts/demos-e2e.mjs says what it exports)
  assets/           optional: data the demo loads (Hexagon map's GeoJSON), with its licence note
  prepare.mjs       optional: writes more data at build time (Beat pad's sounds)
public/demos/<id>/  build output, git-ignored: js/, wasm/, lib/ (the libraries), bindings/, assets/, manifest.json
```

`demo.json` lists one or more `libraries`. Each names the npm package and its exact version and licence, the global the
bindings address, the browser files to serve (`scripts`, `styles`, `extras` such as Leaflet's images, or a `shim` for a
library that ships only ES modules), the typings (package, entry files, generator flags, linked typings packages) and
the bindings package. `assets` describes each data file for the page (source, licence, licence note), and `budget` holds
the size limits.

`pnpm demos:build` (`scripts/build-demos.mjs`) builds every demo, or the ones named, and skips a demo whose inputs have
not changed (`--force` rebuilds). `pnpm build` does not run it and needs no Dart. `pnpm build:deploy` runs both and the
guard in order. `/demos` and `/demos/<id>` are generated from the folders; the loader is `src/scripts/demos/run.ts`.
The whole set builds in about 40 s on this machine (3 to 8 s each: generate the bindings, `dart pub get`, `dart analyze`,
both compilers, the libraries and the data).

### Design (DM-1)

**1. Where the bindings come from.** A demo's committed `pubspec.yaml` depends on `bindgen_<library>`, hosted at
`https://dart-bindgen.ssrk.dev/pub` (D-47, D-52), with the package names BND-1 gives (`bindgen_types_matter_js` for
`@types/matter-js`, `bindgen_h3_js`, `bindgen_tone`). Until that index serves packages, the demo build generates the
bindings itself and writes a git-ignored `pubspec_overrides.yaml` that points those dependencies at them. The Dart
source and the pubspec are the same in both modes (checked: `dart pub get` does not contact the hosted URL while the
override is present). Only the import paths may change once BND-1 fixes each package's file layout. The bindings are
made by the same CLI a user runs, from the site's installed `dart_bindgen`, on typings that the lockfile pins (the
typings package is an exact devDependency, and `demo.json` repeats its version and licence; the build refuses a
mismatch, and a linked typings package such as `@types/geojson` is checked the same way). A bindings package with more
than one file (tone has 672, pixi.js 704) is served as one zip next to its entry file, with a fixed time stamp so the
zip is the same bytes every build; the typings' licence texts travel with the bindings.
*Turned down:* committing the generated Dart to this repository (up to 60,000 lines per demo to review, and it drifts
from the generator); a git or path dependency on the bindings repository (not what a visitor installs, and no hash
check); generating inside `dart pub get` or a build hook (D-47 allows no code to run on install).

**2. Where the Dart is compiled.** In the deploy job of a CI workflow that has a pinned Dart SDK (an exact version,
recorded in every manifest). The job runs `pnpm build:deploy` and uploads the finished `dist/` to Cloudflare as a
prebuilt upload. Locally it is the same script. Two forced builds gave identical bytes for the output files of Peg drop
(same machine, SDK and folder; a build on another machine was not tested). The demos' libraries add 143 MB to
`pnpm install` (86 MB of it pixi.js), because they are devDependencies of the site: one lockfile pins everything, at the
price of install time; a second workspace for the demos would split that off and is not built. The built demos are
9.5 MB in 87 files. Cloudflare's build image (v3) lists Node, pnpm, Bun, Go, Python, Ruby and Hugo, and Dart only as
Embedded Dart Sass (Cloudflare documentation, read 2026-12-20); requests for static assets are free and unlimited, with
20,000 files per version on the Free plan and 25 MiB per file. A reviewer reads the Dart, `demo.json`, `pubspec.yaml`
and the lockfile; the guard (6) compares `dist/` with the manifests.
*Turned down:* Cloudflare's own git build with an SDK download in the build command (it works only if the build command
may download and run an SDK, which the documentation does not say, and it leaves no place to run the browser checks
before the upload); committing the compiled JavaScript and Wasm (unreadable in review, changes with every SDK bump, and
nothing shows it matches the source); building demos in the bindings repository or as release assets in the style of
D-52 (a second pipeline with its own hashes, for output that takes seconds to build).

**3. dart2js or dart2wasm.** Every demo is built with both. The page starts dart2wasm and keeps dart2js as the
fallback, which is what Dart's own deployment guide recommends. `demo.json` lists `compilers`: `js` is required and
`wasm` is optional, so a demo whose library or program does not run as Wasm can ship JavaScript only (none needed to).
The fallback has three rules. First, the two feature probes that dart2wasm writes to `main.support.js` run through
`WebAssembly.validate` before anything is fetched (the build copies their bytes into the manifest, so the page needs no
`eval`). Second, if the module then fails to compile or instantiate, the page starts the dart2js build and says why.
Third, a failure inside `main()` is not retried, because running `main` twice would draw twice. `?compiler=js` and
`?compiler=wasm` force one, and the page links to the other. dart.dev lists Chrome and Edge 137, Firefox 134 and
Safari 26.2 as the first versions that run dart2wasm output. All eight demos run in headless Chrome 159 under both
compilers and under both simulated fallbacks (no Wasm GC, and a module that will not compile). Both compilers use `-O2`
(the safe production level) and no source maps.
*Turned down:* dart2js only (it hides that the bindings compile to Wasm, which D-43 gives as a reason for the new
default); Wasm only (a blank page on an older Safari); sniffing the user agent (wrong as soon as a browser updates);
`-O3` and `-O4` (unsafe optimizations, for a few KB).
Two differences between the compilers showed up in the demos. A JavaScript number read back as `num` is a double under
dart2wasm (`2160` prints as `2160.0`), so Wobbly planet calls `toInt()`. `is` on a JavaScript type is always true in
both, so Beat pad asks `isA<HTMLInputElement>()`.

**4. How a page loads its libraries.** Pinned and self-hosted. Each library is an exact devDependency (the lockfile
holds its integrity hash). The build copies its browser files to `/demos/<id>/lib/` with its LICENSE and records every
file's SHA-384 in the manifest. The loader adds the styles and scripts with an `integrity` attribute, requests each file
with its hash in the address (so a copy cached from an earlier build is never used next to a newer manifest), and checks
that the expected global exists, so a stale or altered copy is refused with a message. Nothing leaves the site, which
keeps the Generator page's promise that only its npm mode talks to a CDN. Several libraries on one page load in the
order the demo lists them (Hexagon map: Leaflet, then h3-js).
A library that ships only ES modules gets a **shim**: three 0.187.0 has a CommonJS file and an ES module but no browser
script, so the build copies `three.module.js` and `three.core.js` and writes a four-line module that imports it and sets
`globalThis.THREE`, which the bindings address. The page loads that module with an `integrity` attribute; the two files
it imports are not covered by it (the browser does not check hashes of static imports), but the guard covers them.
*Turned down:* a CDN with subresource integrity (the same hash upkeep, plus a third-party request and an outage risk
that this site does not otherwise have); an unpinned `latest`; bundling the library with the site's bundler (the
bindings address a global through the JS root, and the library's own build already is the browser file).

**5. Size budgets.** The unit is what a visitor downloads to run the demo, compressed with brotli at level 11. `budget.kb`
is the code: all the library files that are loaded plus the larger of the two Dart builds. `budget.assetsKb` is the
demo's own data, and a demo with data must have one. The build fails over either, and the guard checks `dist/` against
them again. A budget is the measured size plus about a fifth, so growth is noticed; 150 KB is the most a demo gets
without a written reason (`budget.reason`). The page prints the program's, the libraries' and the data's sizes. The page
itself, fonts and the bindings downloads are not counted. Level 11 is the best case; what Cloudflare sends depends on its
own compression, which was not measured. Measured on 2026-12-20 (compressed KB):

| Demo | Libraries | dart2js | dart2wasm | Worst path | Budget | Data (budget) |
|---|---|---|---|---|---|---|
| Peg drop | 22.2 | 18.4 | 10.5 | 40.6 | 60 | none |
| Sticker wall | 49.6 | 17.2 | 16.7 | 66.8 | 85 | none |
| Hexagon map | 91.7 (Leaflet 39.0, h3-js 52.7) | 23.5 | 21.8 | 115.2 | 140 | 40.5 (50) |
| Sort race | 63.3 | 20.7 | 24.0 | 87.3 | 110 | none |
| Pocket sequencer | 65.5 | 19.6 | 15.9 | 85.1 | 105 | none |
| Beat pad | 8.4 | 17.1 | 19.3 | 27.7 | 35 | 88.9 (100) |
| Wobbly planet | 307.3 | 18.3 | 22.2 | 329.5 | 350, reason written | none |
| Firefly jar | 198.6 | 22.6 | 20.9 | 221.3 | 250, reason written | none |

Tone, the library the owner was worried about, compiles to a program of 19.6 KB (dart2js) or 15.9 KB (dart2wasm) even
though its bindings have 672 libraries, because only what the program uses is kept. The two large budgets are the
libraries themselves: three.js ships its browser build unminified (2.0 MB raw, 307 KB compressed; the package has no
`.min` file), and pixi.js's file is 198.6 KB compressed. Minified with a throwaway esbuild install (not a dependency of the
site), the same two files are 754 KB raw and 159.5 KB compressed, so the code budget could fall from 350 KB to about
200 KB; adding a minifier to the demo build is a proposal.

**6. The D-46 guard.** A demo built against a local generator must never be deployed. Three layers hold that.
(a) The build writes each demo's provenance into its manifest, from the same `src/data/generator-source.json` the
Generator page prints: `bindings.source` is `local-build` when the installed `dart_bindgen` is a local build,
`generated` when it is a published version, and `pub` is reserved for packages installed from the bindings
repository; `deployable` follows from it. The manifest also lists every file the build wrote, with its size and hash.
(b) `scripts/check-deployable.mjs` (`pnpm check:deploy`) runs on `dist/` and refuses: a site built with a local
generator, a demo whose bindings did not come from a published generator or the bindings repository, a demo built with
another generator version than the one installed, a missing demo, a file in `dist/` that is missing, differs from its
manifest hash, or is not in the manifest at all, and a demo over either budget. Thirteen tests in `scripts/test-demos.mjs`
(`pnpm demos:test`) show each refusal. Run on this tree today it exits 1 with a reason for every demo. (c)
`pnpm build:deploy` ends with the guard, so a deploy job that runs it cannot reach the upload step when it fails.
Because the guard also reads `generator-source.json`, a local generator makes the whole site undeployable, not only
the demos, which closes the gap that the Generator page had (it relied on the README).
*Turned down:* a rule in the README (what the Generator page had); the guard inside `astro build` (`pnpm build` must
keep passing against a local generator during development); relying on `public/demos/` being git-ignored (it keeps
local output out of git, not out of a local upload).

**The deploy job (design only; no workflow file yet, deployment is out of this brief).** On a push to `main`: check out
with every action pinned by commit SHA; install Node, pnpm and the Dart SDK at the recorded versions; `pnpm install
--frozen-lockfile`; `pnpm demos:test`; `pnpm build:deploy`; run `scripts/demos-e2e.mjs` against `pnpm preview` in
headless Chrome (started with the flags in the script's header: software WebGL and no autoplay block); upload `dist/`.
A push to `dev` runs the same steps up to and including the tests but does not upload, because a preview of a build
made with a local generator would break D-46; previews wait until the generator is published. What cannot be tested
until Cloudflare is set up: the upload, the `application/wasm` content type on the real host, the cache headers (the
loader does not depend on them), and the text type of the `.dart` bindings files (the dev server sends none).

**Adding a demo.** Copy the demo that is closest; pin the library and its typings with `pnpm add -D --save-exact`; edit
`demo.json` (the versions and licences must match `package.json` and the packages), `web/main.dart`, `stage.html`,
`stage.css` and `check.mjs`; run `pnpm demos:build <id>`, then look at `/demos/<id>` and run
`scripts/demos-e2e.mjs --demo <id>`. Put every numbered overload call in a helper at the top of the file, so that a
change to the generator's overload names touches one place per demo.

### The demos (DM-2)

Eight demos, two for each kind, all built. The versions are the ones checked in the generator repository's
`docs/v2-real-packages.md`. What each shows differs in places from the pitch the list first had, because the generated
bindings decided what was possible; the right-hand column says what the finished demo shows.

| Demo | Kind | Pitch | Library and version | What it shows |
|---|---|---|---|---|
| Peg drop | Physics and drawing | Drop coins, blocks and hexagons onto a board of pegs and see which bin they land in. | matter-js 0.20.0, `@types/matter-js` 0.20.2 | A Dart function that JavaScript calls on every collision, typed option objects, values passed both ways |
| Sticker wall | Physics and drawing | Stamp stars, circles and squares onto a canvas, drag them around and resize them with handles; the layout is saved as text you can paste back in. | konva 10.14.0 (ships its types) | A Dart class chain that follows konva's (`Star`, `Circle`, `Rect` are `Shape`s), events that bubble to one handler, the whole layout passed as JSON text, konva's getter-setter functions called with `callAsFunction` |
| Hexagon map | Maps and charts | Click a map and the H3 hexagon around the point lights up with its index; change the resolution with a slider. | Leaflet 1.9.4 (`@types/leaflet` 1.9.23) and h3-js 4.5.0, land from Natural Earth | Two libraries in one program, coordinate pairs passed from one library straight into the other, `fetch` Promises, the linked GeoJSON typings |
| Sort race | Maps and charts | Two sorting algorithms written in Dart race on the same shuffled bars, drawn by a chart. | chart.js 4.6.3 (ships its types) | Dart generators feeding a chart frame by frame, and a hand-written extension type where the generated type is a placeholder (chart.js's option types degrade to named placeholders) |
| Pocket sequencer | Sound | A 16-step drum and bass pattern that you edit by clicking cells. | tone 15.1.22 (ships its types) | `await` on `Tone.start()`, a callback that Tone.js schedules and Dart answers on every step, the instrument class chain, a grid built with `package:web` |
| Beat pad | Sound | Eight pads and eight keys that play drum sounds, with a speed control. | howler 2.2.4 (`@types/howler` 2.2.13), sounds made at build time | Overloaded methods (`rate` reads and writes), sound ids passed both ways, end-of-sound events, `isA` |
| Wobbly planet | 3D and games | A planet whose surface breathes under your pointer, with sliders for the detail and the size of the waves. | three 0.187.0 (`@types/three` 0.187.0) | Dart writing every vertex into a typed array each frame, the `Object3D` hierarchy, an ES-module library loaded through a shim, the double-versus-int difference under dart2wasm |
| Firefly jar | 3D and games | Fireflies drift around a jar and blink out after a few seconds; catch as many as you can. | pixi.js 8.23.0 (8.24.0 is the newest; ships its types) | `await` on `app.init()`, a ticker callback that receives the time step, pointer events on display objects, `Graphics`, `Container` and `Application` as single merged types |

Rulings applied: no map tiles (the land is Natural Earth's 1:110m GeoJSON, unchanged, with its licence note); Beat pad's
sounds are synthesised at build time by `demos/beat-pad/prepare.mjs` from sine waves and noise, CC0, with a licence
note, so no sample is borrowed; three.js has its own budget with the reason written next to it; Phaser stays out.

### Numbered overload calls, after brief OVL (D-57)

The local generator is the one with OVL (D-57): an overload gets a literal name when two or more overloads of its group
each give a single string literal in their first distinguishing parameter, and every other overload keeps its number.
The demos were rebuilt against it. Every numbered call is in one helper per demo, except Peg drop's, which keep the
places Phase A put them. One call changed name; the rest keep their numbers, for the reasons below.

| Demo | Call | Now | Why |
|---|---|---|---|
| Peg drop | `Events.on_14` | `Events.on_collisionStart` | the event is a single literal and the name is free |
| Peg drop | `Events.on_9` | stays `on_9` | matter-js declares `afterRender` twice, so the literal clashes and both overloads fall back (`on_9` and `on_19`) |
| Peg drop | `Runner.run_1` | stays | the overloads differ by arity, not by a literal |
| Sticker wall | `Node.on_1` | stays | konva's `on` is generic over the event name and the overloads differ by parameters |
| Hexagon map | `JS$Map.on_9` | stays | the overload for mouse events lists nine event names in a union; six other overloads of Leaflet's `on` did get names (`on_resize`, `on_tileerror` and so on) |
| Beat pad | `Howl.rate_1`, `rate_2`, `once_3` | stay | `rate` differs by arguments; of howler's `once` overloads only one is a single literal (`"load"`), and a name needs two |
| Firefly jar | `Graphics.fill_2` | stays | the overloads differ by parameter types |
| Sort race, Pocket sequencer, Wobbly planet | none | | |

### What the demos found in the generator and its inputs

Found while building the demos and registered in the generator repository. The state below is the one after its EXP
and I-20 briefs (D-58, D-59, D-60), with the demos rebuilt on the generator's `dev` at `c4d8545`. Each fix was checked
by running the minimal case again.

1. **A barrel that re-exports a name explicitly lost it (I-17): fixed (D-59).** chart.js's `dist/types.d.ts` settles a
   clash between two `export *` lines with `export { Chart, … } from ./types/index.js`. The generated `types.dart` used
   to hide `Chart` from both exports, so the entry library had no `Chart`. It now exports it, and Sort race imports
   `types.dart`. The minimal case (`entry.d.ts` with `export * from ./index; export { Chart } from ./types/index;
   export * from ./types/index`, both files declaring `Chart`) now gives `export index.dart hide Chart; export
   types/index.dart;`.
2. **An interface merged with a class of the same name became two unrelated types (I-20): fixed (D-60).** pixi.js
   declares `Container` and `Application` that way. They are single types now, `Graphics` has `x`, `y`, `alpha`,
   `scale`, `eventMode` and `cursor`, `Container` has `addChild`, and Firefly jar has no casts between halves. The minimal case
   (`export interface Box { tag: string } export declare class Box<T = unknown> { constructor(); value: T } export declare
   class Crate extends Box { size: number }`) gives one `Box<T>` with `value` and `tag`, and `Crate implements Box`.
3. **The output tree of a linked typings package contains the package manager's folders (RS-30): open.** Leaflet's output
   holds `.pnpm/@types+geojson@7946.0.16/node_modules/@types/geojson/index.dart`, and pixi.js's holds
   `.pnpm/eventemitter3@5.0.4/…`, so the import path in Hexagon map is that long. Under a different install layout the
   path would differ, which makes imports depend on how the typings were installed.
4. **Konva's `default` export was bound at `Konva.default` (I-16): fixed by `--root-is-default` (D-58), which these demos do
   not need.** The bindings' `Konva` accessor binds `Konva.default` without the option and `Konva` with it (checked in
   the page: `typeof Konva.default` is `undefined`). It is the only difference between the two outputs: the other 33
   files are identical, and every class Sticker wall uses binds as `Konva.Stage`, `Konva.Layer` and so on either way.
   The demo never reads the accessor, so its build is unchanged. The generator's own real-package run generates konva
   with the option (`tools/realPackages.ts`); if the ready-made package is built the same way, the demo's downloadable
   bindings differ from it in that one line. The
   output also has an `index.dart` now (I-18) that exports the accessor; the demo imports the class files directly.
5. **Several config types have no typed factory (RS-33): open** (konva's `StageConfig` and shape configs, three.js's
   `MeshStandardMaterialParameters`), and chart.js's option types are named placeholders (`DeepPartial` and others). The
   demos build those objects from maps with `jsify()`, and Sort race keeps its hand-written `Dataset` extension type
   for the same reason.
6. **A typings error carried into the bindings.** `@types/matter-js` 0.20.2 declares `Runner.run(engine)`, which
   matter-js 0.20.0 no longer accepts (found in Phase A). Not a generator matter.
7. **A placeholder that is not registered.** pixi.js types `Application.canvas` as `R["canvas"]`, an indexed access on
   the renderer's type parameter, and the bindings name it `UnrepresentableRCanvas`, so Firefly jar casts it to
   `HTMLCanvasElement`. It is the one cast that is left between pixi.js types and the DOM.
