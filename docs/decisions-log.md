# Decisions (full log)

Every decision ever made here, in order, with its reasons: accepted, superseded, deferred and pending alike. This file
is **append-only**. The only edit to an existing entry is its **Status** line, when a later decision supersedes or
refines it, or when a pending or observed one is settled.

What is in force now is listed in [decisions.md](decisions.md). Nobody needs to read this file through: open the
entries a brief cites, by ID (`### D-NN`).

**Entry format**

```
### D-NN: short title
- **Status:** Accepted | Superseded by D-NN | Refined by D-NN | Deferred | Pending | Observed
- **Scope:** global | area: <name>
- **Date:** YYYY-MM-DD
- **Decision:** what was decided, as precisely as it needs to be.
- **Why:** the reasons, and the alternatives turned down.
- **Supersedes:** D-NN: what changed and why the old decision no longer holds.   (only when it replaces one)
- **Ref:** a doc, an ADR, a brief item.                                           (optional)
```

A superseding entry carries enough of the old decision's story that a reader understands the change without opening
the old entry; the old entry stays for the rest.

---

### D-01: Name and place
- **Status:** Accepted
- **Scope:** global
- **Date:** 2026-12-19
- **Decision:** The project is **dart_bindgen-site**, public at `github.com/codewithsam110g/dart_bindgen-site` and served at `dart-bindgen.ssrk.dev`.
- **Why:** The site is an outside consumer of the generator, so it has its own repository (generator D-39).

### D-02: Licence
- **Status:** Accepted
- **Scope:** global
- **Date:** 2026-12-19
- **Decision:** **Apache-2.0**. Trimmed typings, demo libraries and demo data keep their own licences, which are shipped or named beside them.
- **Why:** The same licence as the generator.

### D-03: Process
- **Status:** Accepted
- **Scope:** global
- **Date:** 2026-12-25
- **Decision:** **D3** (docs-driven development), per `docs/process.md`: decisions and briefs are written before the code, and `docs/` is the only shared state.
- **Why:** The first rounds (GEN-1, DEMO-1) ran on `docs/plan.md` and the generator's decisions. That file mixed design, rules, status and findings, which now have a page each.
- **Ref:** [process.md](process.md)

### D-04: Commits and attribution
- **Status:** Accepted
- **Scope:** global
- **Date:** 2026-12-25
- **Decision:** Implementation agents never commit. The planner commits approved briefs and verified work after review. No AI attribution in commits, pull requests, code or pages.
- **Why:** A commit is the record of what was reviewed.
- **Ref:** [process.md](process.md)

### D-05: The generator's decisions bind here and stay there
- **Status:** Accepted
- **Scope:** global
- **Date:** 2026-12-25
- **Decision:** Decisions that concern the generator and the site together are made in the generator repository and are not copied: **generator D-39** (the site), **D-46** (develop against a local build, deploy only a published version), **D-47**, **D-52** and **D-56** (ready-made bindings and what may be claimed about them). They are cited as "generator D-NN"; a bare `D-NN` is this repository's own. Older briefs, demo notes and code comments written before this date use the bare number for the generator's. Changing one of the five is a decision in the [generator's log](https://github.com/codewithsam110g/dart_bindgen/blob/dev/docs/decisions-log.md).
- **Why:** Two copies of one decision drift apart.

### D-06: Branches and deploys
- **Status:** Accepted
- **Scope:** global
- **Date:** 2026-12-25
- **Decision:** `dev` is the working branch. `main` moves only through a pull request from `dev` that the owner merges, and a push to `main` is what deploys. `main` never points at a local generator build (generator D-46).
- **Why:** The public site changes only when the owner says so.

### D-07: A page says only what is true today
- **Status:** Accepted
- **Scope:** global
- **Date:** 2026-12-20
- **Decision:** Every claim about the generator or the bindings can be traced to their docs or to a command that was run. Something unreleased is described as unreleased. What a package check proves is worded as generator D-56 allows and no stronger. Text puts the point first, in plain words, without filler and without em dashes.
- **Why:** The owner rejected early copy that buried its points and pages that suggested downloads which did not exist. Trust is the reason the bindings are built the way they are.
- **Ref:** `scripts/check-text.mjs`

### D-08: Static pages, no client-side routing
- **Status:** Accepted
- **Scope:** area: site
- **Date:** 2026-12-20
- **Decision:** The site is built with Astro as separate static HTML pages, with no client framework and no client-side routing. Scripts exist only where a page needs them: the Generator, the demos and small controls. HTML compression stays off, and the build fails on words glued to inline elements.
- **Why:** The owner asked for real pages, not a single-page app. Compression removed the spaces beside inline elements ("addweb").
- **Ref:** `astro.config.mjs`, `scripts/check-text.mjs`

### D-09: Examples are generated, never edited
- **Status:** Accepted
- **Scope:** area: site
- **Date:** 2026-12-19
- **Decision:** Every generated Dart example on the site is produced by the installed `dart_bindgen` command when the site is built.
- **Why:** Hand-edited output would show something users do not get.
- **Ref:** `scripts/generate-examples.mjs`

### D-10: Visual rules
- **Status:** Accepted
- **Scope:** area: design
- **Date:** 2026-12-20
- **Decision:** The rules in [design.md](design.md) hold for every page: one type family, the two code fields as the only bold element, one accent, light and dark, no load animation, no eyebrow labels, badges, stat strips or card grids. A visual addition carries real information.
- **Why:** Chosen with the owner, who asked for more character without bloat. The load animation was removed because it looked like a glitch.
- **Ref:** [design.md](design.md)

### D-11: Nothing typed leaves the browser
- **Status:** Accepted
- **Scope:** area: generator page
- **Date:** 2026-12-20
- **Decision:** The Generator runs `dart_bindgen` in a web worker in the visitor's browser. Only its npm mode talks to another host (jsDelivr), and the page says so. A share link holds the content in the URL fragment, which is not sent to a server.
- **Why:** Visitors may paste private typings.
- **Ref:** [milestones/GEN-1.md](milestones/GEN-1.md)

### D-12: Demo libraries are pinned and self-hosted
- **Status:** Accepted
- **Scope:** area: demos
- **Date:** 2026-12-20
- **Decision:** Each demo's JavaScript library is an exact dependency, served from the site with its licence, and loaded with an integrity hash. Demo data has a licence that allows shipping it, with its note beside it: no third-party map tiles, no borrowed sound samples. No demo makes a request outside the site.
- **Why:** A CDN adds a third party and an outage the site does not otherwise have.
- **Ref:** [demos.md](demos.md), parts 4 and 5

### D-13: Demos run Wasm first and fall back to JavaScript
- **Status:** Accepted
- **Scope:** area: demos
- **Date:** 2026-12-20
- **Decision:** Every demo is built with dart2wasm and dart2js. The page starts Wasm when the browser supports it and falls back before `main()` runs, saying why. A failure inside `main()` is not retried.
- **Why:** Shows that the bindings compile to Wasm without a blank page in older browsers.
- **Ref:** [demos.md](demos.md), part 3

### D-14: Demos have a size budget
- **Status:** Accepted
- **Scope:** area: demos
- **Date:** 2026-12-20
- **Decision:** Each demo has a budget in compressed kilobytes for its worst path, and one for its data. The build and the deploy guard fail over it. More than 150 KB needs a written reason.
- **Why:** Growth should be noticed and explained.
- **Ref:** [demos.md](demos.md), part 5

### D-15: Dart is compiled in the deploy job
- **Status:** Accepted
- **Scope:** area: deploy
- **Date:** 2026-12-20
- **Decision:** A CI job with a pinned Dart SDK builds the site and the demos, runs the browser checks and uploads the finished files. Built output is not committed, and Cloudflare's own build is not used.
- **Why:** Cloudflare's build image has no Dart SDK and leaves no place to run the browser checks before the upload.
- **Ref:** [demos.md](demos.md), part 2

### D-16: A demo is a toy
- **Status:** Accepted
- **Scope:** area: demos
- **Date:** 2026-12-26
- **Decision:** Each demo is one physical thing a visitor can play with, made of one material and drawn with crisp shapes, and it pushes back: whatever is touched moves, bends, falls or answers at once. Something is worth doing in the first five seconds without reading, and there is a reason to try again. The planet is the reference. Not used: soft glows, blurs, gradient skies, particles for atmosphere, night scenes, stock pretty pictures, a widget with a score, betting or gambling in any form or wording. The Dart source beside the toy stays readable, because it is what the page is about.
- **Why:** the owner's review of the first eight: the demos looked like prototypes, and a prettier firefly scene with glow and a moonlit sky looked machine-made, while the low-poly planet that dents and ripples was liked. Turned down: polishing the old demos' looks without changing what they do.
- **Ref:** [milestones/DEMO-2.md](milestones/DEMO-2.md), [demos.md](demos.md)
