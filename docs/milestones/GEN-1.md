# GEN-1 brief: the Generator page

*Written before this repository had its own decisions: a bare D-NN here is a decision of the generator repository (D-05).*

**Status:** Done (2026-12-20)
**Implementer:** a fresh implementer (Sonnet 5.5).
**Branch:** `dev` in this repository (`main` stays on the published dart_bindgen and deployable; D-46 in the generator
repository).
**Decisions (generator repository, `docs/decisions-log.md`):** D-39, D-40, D-45, D-46.
**Read first:** `docs/demos.md`, this brief, `README.md`, and in the generator repository: `README.md` "Use as a
library" (the API you call), the decision entries above.

## Outcome

On `/generator` a visitor turns TypeScript declarations into Dart bindings in their own browser. They can type or paste
one file and see the Dart update as they type; drop several `.d.ts` files or a folder; or enter an npm package name and
fetch its typings from a CDN. They choose the output and the JS root, read the diagnostics, copy a file or download
everything. Nothing the visitor types or drops leaves their browser; only the package fetch talks to the CDN.

## What already exists

- `src/scripts/generator.worker.ts`: runs `generate()` from `dart_bindgen` in a module web worker. A feasibility test
  ran it in headless Chrome from static files: h3 in 116 ms, correct output. Rewrite it as you need.
- `package.json` currently points `dart_bindgen` at a local tarball in `/tmp` (uncommitted). Replace that with G1.
- A headless Chrome harness that waits for asynchronous results: `node /tmp/gen-tools/cdp-wait.mjs <port> <url>
  <js-expression> [timeoutMs]` with Chrome started as `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  --headless=new --disable-gpu --no-first-run --user-data-dir=/tmp/gen1-chrome --remote-debugging-port=<port>
  about:blank`. Plain `--dump-dom` cannot wait for a worker and always shows the initial state. Copy the harness into
  `scripts/` if you keep using it.

## Items

| ID | Item |
|----|------|
| G1 | **The local build, done properly (D-46).** `scripts/use-local-generator.mjs` builds and packs dart_bindgen from the generator repository (default `../dartify`, overridable by an environment variable), puts the tarball at `.local/dart_bindgen.tgz` (git-ignored), installs it (`package.json`: `"dart_bindgen": "file:.local/dart_bindgen.tgz"`), and writes `src/data/generator-source.json` with where the build came from (local: the commit and branch; published: the version). The Generator page says which build it runs. The examples script keeps working on the same dependency. |
| G2 | **The worker protocol.** Requests carry an id, the files, the inputs, the target, the JS root and any linked packages; responses carry the id, `ok`, the files, the diagnostics and the time taken. A newer request supersedes an older one: typing is debounced (about 300 ms) and stale results are dropped by id. The compiler loads once; the page shows that it is loading, because the first load downloads about 1.2 MB. |
| G3 | **Three ways in.** (a) **Editor:** a plain code editor (a styled textarea is enough: monospace, Tab inserts spaces, no new editor dependency), preloaded with a real example, regenerating as you type. (b) **Files:** a drop zone and a file picker (multiple files, and folders through the directory picker); the dropped paths are kept, so imports and a dropped `node_modules` resolve; every `.d.ts` outside `node_modules` is an input by default. (c) **npm package:** a name field (`leaflet`, `@types/leaflet`, `dayjs`); resolve the version and the file list through jsDelivr's data API, download the package's `.d.ts` files (capped, for example 400 files or 20 MB, with a clear message when the cap is hit), find the typings entry (`types`/`typings`, or the `@types` package when the package ships none), and fetch the typings of the dependencies they import, linked with `linkPackage()`; show what was fetched. Say on the page that this mode fetches from jsDelivr. |
| G4 | **Options and output.** The output as a segmented control (`dart:js_interop`, the default, and `package:js`); a JS root field; a diagnostics list (severity, code, file and line, message); the generated files as a list with a viewer, per-file copy and download, and "Download all" as a zip of the visitor's own output (the `fflate` package is allowed for this). |
| G5 | **A link to share the editor.** The editor's content and options encoded in the URL fragment (compressed with the browser's `CompressionStream`), restored on load; no server. |
| G6 | **Design.** Follow the frontend-design and gemini-frontend-design skills. Match the site exactly: its tokens, the code-field colours and `.codeblock` styles, the segmented control. It is a workspace page: it opens straight into the tool, no hero. Keyboard accessible, responsive (the two panes stack on a phone), light and dark. |
| G7 | **Copy.** Plain and point first, like the rest of the site (the write-like-me writing guide, applied with judgement). Errors say what went wrong and what to do. |
| G8 | **Tests and checks.** `pnpm build` passes (it includes the text check). With the harness, show in headless Chrome: the editor generates h3 in both outputs; files mode with Leaflet and `@types/geojson` (from `/tmp/pjs-real/node_modules`, read-only) resolves `geojson` (0 unresolved references); npm mode fetches and generates `dayjs` over the network; a share link restores the editor. Screenshots at desktop and phone width (390 px through an iframe page, removed afterwards), light and dark. |

## Allowed dependencies

`fflate` (pinned exact version, at least two weeks old) for "Download all". Anything else is a proposal.

## Non-goals

Live demos, the bindings catalogue, deployment, Cloudflare setup, and any change to the generator repository. No git
operations that change state: leave the work uncommitted on `dev`.

## Acceptance

1. `pnpm build` passes.
2. Each G8 scenario is shown working in headless Chrome, with the commands and the results in the report.
3. The page states which dart_bindgen build it runs and that the npm mode fetches from jsDelivr.
4. Screenshots reviewed at both widths and both themes; nothing overflows or overlaps.
