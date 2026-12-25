# Roadmap

Each milestone gets one or more briefs in [`milestones/`](milestones/) before implementation starts. A milestone closes
when its acceptance criteria are verified and the user has reviewed it. Status is updated at every merge.

| M | Title | Outcome | Status |
|---|-------|---------|--------|
| GEN-1 | The Generator page | dart_bindgen runs in the visitor's browser, from an editor, files or an npm package ([brief](milestones/GEN-1.md)) | Done (2026-12-20) |
| DEMO-1 | Live demos | Eight Dart programs drive real libraries, under both compilers ([brief](milestones/DEMO-1.md)) | Done (2026-12-20) |
| SITE-1 | Ready for 2.0.0 | A Bindings page, docs that match 2.0.0, and the check and deploy workflows ([brief](milestones/SITE-1.md)) | Done (2026-12-25) |
| DEMO-2 | Demos worth playing with | Eight toys instead of eight widgets, and pictures of them on the Demos and home pages (D-16, [brief](milestones/DEMO-2.md)) | Done (2026-12-26) |
| L1 | Launch | Built with the published 2.0.0, the packages installable from `/pub`, live at `dart-bindgen.ssrk.dev` | Planned, waits for 2.0.0 on npm and Cloudflare access |

**Launch steps, in order:** 2.0.0 on npm; `pnpm generator:published`; the konva demo built with `--root-is-default`, like the
released package; the bindings packages released and their index on `pub-index`; the owner merges `dev` into `main`.

**After the launch:** demos that install the released `bindgen_` packages instead of generating their own; three.js
minified in the demo build (about 160 KB instead of 307 KB compressed); perhaps an in-browser terminal that runs the
real command line on a virtual file system.

**Status values:** Planned · Brief drafted · In progress · Done (date, links to brief and fix rounds) · Dropped (reason).
