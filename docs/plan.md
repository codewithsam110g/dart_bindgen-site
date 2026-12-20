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

**Where it stands (brief DEMO-1, phase A).** The pipeline below is built and one demo runs on it, Peg drop (matter-js,
`/demos/peg-drop`). The other demos wait for the planner's ruling on this section. Nothing here is deployed (D-46).

### How a demo is laid out

```
demos/<id>/
  demo.json         what the page prints: library, typings, bindings package, compilers, size budget, text
  pubspec.yaml      the Dart program's packages; the bindings are a hosted dependency (see 1)
  web/main.dart     the program that is compiled, and the file the page shows, unedited
  stage.html        the demo's own controls and the element the program draws into
  stage.css         the colours the program reads from the page's CSS
public/demos/<id>/  build output, git-ignored: js/, wasm/, lib/ (the library), bindings/, manifest.json
```

`pnpm demos:build` (`scripts/build-demos.mjs`) builds every demo, or the ones named, and skips a demo whose inputs have
not changed (`--force` rebuilds). `pnpm build` does not run it and needs no Dart. `pnpm build:deploy` runs both and the
guard in order. `/demos` and `/demos/<id>` are generated from the folders; the loader is `src/scripts/demos/run.ts`.

### Design (DM-1)

**1. Where the bindings come from.** A demo's committed `pubspec.yaml` depends on `bindgen_<library>`, hosted at
`https://dart-bindgen.ssrk.dev/pub` (D-47, D-52). Until that index serves packages, the demo build generates the
bindings itself and writes a git-ignored `pubspec_overrides.yaml` that points that one dependency at them. The Dart
source and the pubspec are the same in both modes (checked: `dart pub get` does not contact the hosted URL while the
override is present). Only the import path may change once BND-1 fixes the package's file layout; today it is
`package:bindgen_matter_js/index.dart`, named after the typings file. The bindings are made by the same CLI a user runs,
from the site's installed `dart_bindgen`, on typings that the lockfile pins (the typings package is an exact
devDependency, and `demo.json` repeats its version; the build refuses a mismatch).
*Turned down:* committing the generated Dart to this repository (about 2,850 lines per demo to review, and it drifts
from the generator); a git or path dependency on the bindings repository (not what a visitor installs, and no hash
check); generating inside `dart pub get` or a build hook (D-47 allows no code to run on install).

**2. Where the Dart is compiled.** In the deploy job of a CI workflow that has a pinned Dart SDK (an exact version,
recorded in every manifest). The job runs `pnpm build:deploy` and uploads the finished `dist/` to Cloudflare as a
prebuilt upload. Locally it is the same script. For Peg drop, generating the bindings, `dart pub get`, `dart analyze`
and both compilers take 3.2 s, so eight demos add well under a minute. Two forced builds gave identical bytes for all five
output files (same machine, SDK and folder; a build on another machine was not tested). Cloudflare's build image (v3)
lists Node, pnpm, Bun, Go, Python, Ruby and Hugo, and Dart only as Embedded Dart Sass (Cloudflare documentation, read
2026-12-20); requests for static assets are free and unlimited, with 20,000 files per version on the Free plan and 25 MiB
per file. A reviewer reads the Dart, `demo.json`, `pubspec.yaml` and the lockfile; the guard (6) compares `dist/` with
the manifests.
*Turned down:* Cloudflare's own git build with an SDK download in the build command (it works only if the build command
may download and run an SDK, which the documentation does not say, and it leaves no place to run the browser checks
before the upload); committing the compiled JavaScript and Wasm (unreadable in review, changes with every SDK bump, and
nothing shows it matches the source); building demos in the bindings repository or as release assets in the style of
D-52 (a second pipeline with its own hashes, for output that takes seconds to build).

**3. dart2js or dart2wasm.** Every demo is built with both. The page starts dart2wasm and keeps dart2js as the
fallback, which is what Dart's own deployment guide recommends. `demo.json` lists `compilers`: `js` is required and
`wasm` is optional, so a demo whose library or program does not run as Wasm can ship JavaScript only. The fallback has
three rules. First, the two feature probes that dart2wasm writes to `main.support.js` run through
`WebAssembly.validate` before anything is fetched (the build copies their bytes into the manifest, so the page needs no
`eval`). Second, if the module then fails to compile or instantiate, the page starts the dart2js build and says why.
Third, a failure inside `main()` is not retried, because running `main` twice would draw twice. `?compiler=js` and
`?compiler=wasm` force one, and the page links to the other. dart.dev lists Chrome and Edge 137, Firefox 134 and
Safari 26.2 as the first versions that run dart2wasm output. Peg drop, measured: dart2wasm 28.1 KB raw and 10.5 KB
brotli (module and loader), dart2js 66.1 KB raw and 18.4 KB brotli; headless Chrome 159 ran both with the same program.
Both compilers use `-O2` (the safe production level) and no source maps.
*Turned down:* dart2js only (it hides that the bindings compile to Wasm, which D-43 gives as a reason for the new
default); Wasm only (a blank page on an older Safari); sniffing the user agent (wrong as soon as a browser updates);
`-O3` and `-O4` (unsafe optimizations, for a few KB).

**4. How a page loads its library.** Pinned and self-hosted. The library is an exact devDependency (the lockfile holds
its integrity hash). The build copies its browser file to `/demos/<id>/lib/` with its LICENSE and records the file's
SHA-384 in the manifest. The loader adds the script with an `integrity` attribute and checks that the expected global
exists, so a stale or altered copy is refused with a message. Nothing leaves the site, which keeps the Generator page's
promise that only its npm mode talks to a CDN.
*Turned down:* a CDN with subresource integrity (the same hash upkeep, plus a third-party request and an outage risk
that this site does not otherwise have); an unpinned `latest`; bundling the library with the site's bundler (the
bindings address a global through the JS root, and the library's own build already is the browser file).
*Not built, needed later:* a library that ships no script defining its global. three's `package.json` lists a CommonJS
file and an ES module, and no browser global build was checked. Such a demo needs a small shim, a module the build
writes that imports the library and sets `globalThis.THREE`; `demo.json` would name it.

**5. Size budget.** The unit is what a visitor downloads to run the demo, compressed with brotli at level 11: the
library plus the larger of the two Dart builds. `budget.kb` in `demo.json` sets it, the build fails over it, and the
guard checks `dist/` against it again. A new demo starts at 150 KB; a demo whose library is large by nature (three,
pixi.js, phaser, maplibre) states a higher number with a reason beside it. Peg drop uses 40.6 KB of its 60 KB (library
22.2, program 10.5 to 18.4). The page prints the program's and the library's sizes. The page itself, fonts and the
bindings file (downloaded only on request) are not counted. Level 11 is the best case; what Cloudflare sends depends on
its own compression, which was not measured.

**6. The D-46 guard.** A demo built against a local generator must never be deployed. Three layers hold that.
(a) The build writes each demo's provenance into its manifest, from the same `src/data/generator-source.json` the
Generator page prints: `bindings.source` is `local-build` when the installed `dart_bindgen` is a local build,
`generated` when it is a published version, and `pub` is reserved for packages installed from the bindings
repository; `deployable` follows from it. (b) `scripts/check-deployable.mjs` (`pnpm check:deploy`) runs on `dist/` and
refuses: a site built with a local generator, a demo whose bindings did not come from a published generator or the
bindings repository, a demo built with another generator version than the one installed, a missing demo, a file in
`dist/` that differs from its manifest hash, and a demo over its budget. Nine tests in `scripts/test-demos.mjs`
(`pnpm demos:test`) show each refusal. Run on this tree today it exits 1 with three reasons. (c) `pnpm build:deploy`
ends with the guard, so a deploy job that runs it cannot reach the upload step when it fails. Because the guard also
reads `generator-source.json`, a local generator makes the whole site undeployable, not only the demos, which closes
the gap that the Generator page had (it relied on the README).
*Turned down:* a rule in the README (what the Generator page had); the guard inside `astro build` (`pnpm build` must
keep passing against a local generator during development); relying on `public/demos/` being git-ignored (it keeps
local output out of git, not out of a local upload).

**The deploy job (design only; no workflow file yet, deployment is out of this brief).** On a push to `main`: check out
with every action pinned by commit SHA; install Node, pnpm and the Dart SDK at the recorded versions; `pnpm install
--frozen-lockfile`; `pnpm demos:test`; `pnpm build:deploy`; run `scripts/demos-e2e.mjs` against `pnpm preview` in headless
Chrome; upload `dist/`. A push to `dev` runs the same steps up to and including the tests but does not upload, because a preview
of a build made with a local generator would break D-46; previews wait until the generator is published. What cannot be tested until Cloudflare is set up: the upload, the `application/wasm` content
type on the real host, and the text type of the `.dart` bindings files (the dev server sends none).

**Adding a demo.** Copy `demos/peg-drop`; pin the library and its typings with `pnpm add -D --save-exact`; edit
`demo.json` (the versions must match `package.json`), `web/main.dart`, `stage.html` and `stage.css`; run
`pnpm demos:build <id>`, then look at `/demos/<id>` and run `scripts/demos-e2e.mjs`.

### The demo list (DM-2)

Eight demos, two for each kind. Versions are the ones checked in the generator repository's
`docs/v2-real-packages.md` (all compile under dart2js in both outputs); only h3-js, Leaflet and three.js have runtime
tests there, so the others carry the extra risk that their bindings have not been run yet. Peg drop is built.

| Demo | Kind | Pitch | Library and version | What it shows |
|---|---|---|---|---|
| Peg drop (built) | Physics and drawing | Drop coins, blocks and hexagons onto a board of pegs and see which bin they land in. | matter-js 0.20.0, `@types/matter-js` 0.20.2 | A Dart function that JavaScript calls on every collision, typed option objects, values passed both ways |
| Sticker wall | Physics and drawing | Stamp stars, circles and notes onto a canvas, drag them around and resize them with handles; the layout is saved as text you can paste back in. | konva 10.14.0 (ships its types) | Classes and inheritance (`Star`, `Circle` and `Rect` are all `Shape`), typed drag events, a value both ways as a JSON string |
| Hexagon map | Maps and charts | Click a map and the H3 hexagon around the point lights up with its index; change the resolution with a slider. | Leaflet 1.9.4 (`@types/leaflet` 1.9.23) and h3-js 4.5.0 | Two libraries in one program, arrays of coordinate pairs passed both ways, map events, GeoJSON typings linked in |
| Sort race | Maps and charts | Two sorting algorithms written in Dart race on the same shuffled bars, drawn by a chart. | chart.js 4.6.3 (ships its types) | Nested typed option objects, typed arrays shared with JavaScript, an animation loop that updates a chart |
| Pocket sequencer | Sound | A 16-step drum and bass pattern you edit by clicking cells. | tone 15.1.22 (ships its types) | `await` on a JavaScript Promise (starting the audio), a callback JavaScript schedules and Dart answers on every step, a class hierarchy (`Synth`, `MembraneSynth`) |
| Beat pad | Sound | Eight pads and eight keys that play short samples, with a speed control. | howler 2.2.4 (`@types/howler` 2.2.13) | Overloaded methods (`rate` reads and writes), sound ids passed both ways, end-of-sound events |
| Wobbly planet | 3D and games | A sphere whose surface breathes under your mouse, with sliders for detail and speed. | three 0.187.0 (`@types/three` 0.187.0) | Typed arrays: Dart writes vertex positions into a `Float32Array` every frame, plus class inheritance and a render loop |
| Firefly jar | 3D and games | Fireflies drift around a jar; catch them before they blink out. | pixi.js 8.23.0 (8.24.0 is the newest; ships its types) | `await` on `app.init()`, a ticker callback with a time step, pointer events on display objects |

Things to settle before building the rest:

- **Hexagon map needs map tiles or none.** Tiles come from a third-party server, which breaks the site's rule that nothing
  leaves the page (4). The alternative is a self-hosted world outline as GeoJSON, which also shows the `geojson` typings.
- **Beat pad needs samples with a licence that allows shipping them** (CC0 or similar); they would be served from the site.
- **Wobbly planet needs the shim from 4**, and three is the largest library in the list, so its budget needs a reason.
- **Pocket sequencer's bindings are large** (672 libraries in the verification run), so its Dart size must be measured early.
- **Phaser was left out** on purpose: its usual style is subclassing `Phaser.Scene`, which Dart bindings cannot do (it
  also accepts scene objects holding callbacks, so a Phaser demo is possible but shows less of the bindings than pixi.js).
