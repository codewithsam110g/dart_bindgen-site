# Live demos

*Written before this repository had its own decisions: a bare D-NN here is a decision of the generator repository (D-05).*

The rules that hold are D-12 to D-15 in [decisions.md](decisions.md); this page has the reasons, the measurements and what was
turned down.

Small Dart programs that call real JavaScript libraries in the visitor's browser through generated `dart:js_interop`
bindings, with the Dart source shown next to the running program. The owner chose four kinds for the first set, each
fun and a little quirky rather than a tour of features: physics and drawing, maps and charts, sound, and 3D and games.

**Where it stands.** The pipeline was built in DEMO-1. DEMO-2 made every demo a toy (D-16) and replaced three of them. All
eight run under both compilers in headless Chrome, with bindings from the published dart_bindgen 2.0.1.

## How a demo is laid out

```
demos/<id>/
  demo.json         what the page prints and the build needs: libraries, typings, bindings packages, data
                    files, compilers, size budgets, text
  pubspec.yaml      the Dart program's packages; the bindings are hosted dependencies (see 1)
  web/main.dart     the program: the library calls, the events and the behaviour
  web/*.dart        optional: drawing and geometry, in files named after what they hold. The page shows every
                    file as a tab, exactly as it is compiled
  stage.html        the demo's own controls and the element the program draws into
  stage.css         the colours the program reads from the page, and the demo's layout
  check.mjs         the browser checks (scripts/demos-e2e.mjs says what it exports)
  assets/           optional: data the demo loads (Find the city's GeoJSON), with its licence note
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

## Design (DM-1)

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
dart2wasm (`2160` prints as `2160.0`), so a program calls `toInt()` before it prints one. `is` on a JavaScript type is always true in
both, so a program that has to know asks `isA<HTMLInputElement>()`.

**4. How a page loads its libraries.** Pinned and self-hosted. Each library is an exact devDependency (the lockfile
holds its integrity hash). The build copies its browser files to `/demos/<id>/lib/` with its LICENSE and records every
file's SHA-384 in the manifest. The loader adds the styles and scripts with an `integrity` attribute, requests each file
with its hash in the address (so a copy cached from an earlier build is never used next to a newer manifest), and checks
that the expected global exists, so a stale or altered copy is refused with a message. Nothing leaves the site, which
keeps the Generator page's promise that only its npm mode talks to a CDN. Several libraries on one page load in the
order the demo lists them (Find the city: Leaflet, then h3-js).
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
own compression, which was not measured. Measured on 2026-12-26 (compressed KB):

| Demo | Libraries | dart2js | dart2wasm | Worst path | Budget | Data (budget) |
|---|---|---|---|---|---|---|
| Wobbly planet | 307.3 | 22.3 | 27.8 | 335.1 | 350, reason written | none |
| Koi pond | 198.6 | 29.8 | 29.2 | 228.4 | 250, reason written | none |
| Peg drop | 22.2 | 19.2 | 18.8 | 41.4 | 60 | none |
| Sort race | 63.3 | 22.9 | 25.9 | 89.2 | 110 | none |
| Find the city | 91.7 | 25.5 | 24.7 | 117.1 | 140 | 40.5 (50) |
| Beat pad | 8.4 | 23.6 | 24.7 | 33.1 | 35 | 88.9 (100) |
| Music box | 65.5 | 28.1 | 26.5 | 93.6 | 105 | none |
| Sticker wall | 49.6 | 29.0 | 33.4 | 83.0 | 100 | 1.8 (5) |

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

## The demos

Eight toys, each made of one material (D-16). The Demos page shows them in this order.

| Demo | Library | Material | What you do | What the program shows |
|---|---|---|---|---|
| Wobbly planet | three 0.187.0 | clay | Throw the moon round the planet or into it | A typed array written on every frame, the `Object3D` hierarchy, a module library behind a shim |
| Koi pond | pixi.js 8.23.0 | cut paper | Feed the koi until they follow the pointer | `await` on `app.init()`, a ticker callback, typed pixi.js pointer events |
| Peg drop | matter-js 0.20.0 | painted wood | Turn the board and let the balls run back | A Dart callback on every collision, typed option objects, values both ways |
| Sort race | chart.js 4.6.3 | enamel | Draw an order and start four sorts | Dart generators that feed charts, a chart.js plugin written in Dart |
| Find the city | leaflet 1.9.4 and h3-js 4.5.0 | a printed map | Guess where a city is with hexagons | Two libraries in one program, `fetch` awaited as a Future |
| Beat pad | howler 2.2.4 | rubber and plastic | Play pads and record a loop in layers | Sound numbers passed both ways, overloads that keep numbers |
| Music box | tone 15.1.22 | brass and wood | Turn a disc by hand and pin your own tune | Notes scheduled between two frames, one field for different instrument classes |
| Sticker wall | konva 10.14.0 | vinyl | Peel stickers, stick them on a lid, save a PNG | A class chain that follows konva's, nested groups, a canvas turned into a picture |

The land in Find the city is Natural Earth's 1:110m GeoJSON, unchanged. Beat pad's sounds are synthesised at build time by
`demos/beat-pad/prepare.mjs`, and the stickers are drawn for this site; both are CC0. Two of the music box's tunes are
traditional and the third is our own.

*Turned down, with the owner's review (DEMO-2):* Firefly jar (a pretty night scene with glow, and little to do), Hexagon map
(replaced by the guessing game) and Pocket sequencer (a grid of cells; the music box does the same with an object). The old
addresses redirect (`public/_redirects`). In Peg drop, planks, hexagons, dividers and pegs that could be dragged: the
pieces wedged, and a drag could mean three things. Also turned down: anything that starts by itself when something is only
being set up, in any demo.

**Pictures.** `scripts/demos-e2e.mjs --only pictures` photographs every toy while it is played and writes
`src/assets/demos/<id>.webp`, each under 40 KB. They are committed; run it again when a toy looks different.

## Numbered overload calls, after brief OVL (D-57)

The local generator is the one with OVL (D-57): an overload gets a literal name when two or more overloads of its group
each give a single string literal in their first distinguishing parameter, and every other overload keeps its number.
The demos were rebuilt against it. The numbered calls the toys make now:

| Demo | Call | Why |
|---|---|---|
| Peg drop | `Events.on_collisionStart` | the event is a single literal and the name is free |
| Find the city | `JS$Map.on_9`, `latLngBounds_1` | the overload for mouse events lists nine event names in a union; the others differ by parameters |
| Beat pad | `Howl.volume_3` | the overloads differ by parameter types |
| Koi pond | `Graphics.fill_1` | the overloads differ by parameter types |
| Sticker wall | `Node.on_1` | konva's `on` is generic over the event name and the overloads differ by parameters |
| Wobbly planet, Sort race, Music box | none | |

## What the demos found in the generator and its inputs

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
   `scale`, `eventMode` and `cursor`, `Container` has `addChild`, and a program needs no casts between halves. The minimal case
   (`export interface Box { tag: string } export declare class Box<T = unknown> { constructor(); value: T } export declare
   class Crate extends Box { size: number }`) gives one `Box<T>` with `value` and `tag`, and `Crate implements Box`.
3. **The output tree of a linked typings package contains the package manager's folders (RS-30): open.** Leaflet's output
   holds `.pnpm/@types+geojson@7946.0.16/node_modules/@types/geojson/index.dart`, and pixi.js's holds
   `.pnpm/eventemitter3@5.0.4/…`, so an import of the linked typings is that long (no demo imports them any more). Under a different install layout the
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
   the renderer's type parameter, and the bindings name it `UnrepresentableRCanvas`, so Koi pond casts it to
   `HTMLCanvasElement`. It is the one cast that is left between pixi.js types and the DOM.
8. **konva's `findAncestor` is typed as always returning a node** but returns nothing when there is none. dart2js passes the
   missing value on and dart2wasm throws. A typings error; Sticker wall listens on each group and does not call it.
9. **pixi.js's `Rectangle` does not implement `IHitArea` in the bindings**, because TypeScript accepts it by its shape. Koi
   pond casts `app.screen` in one place.
