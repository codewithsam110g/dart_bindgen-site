# DEMO-2 brief: demos worth playing with

**Status:** Done (2026-12-26, merged into `dev`; approved the same day: the owner liked the planet, turned the firefly jar down, and asked for the rest)
**Implementer:** Opus 5.6 at low effort, as its own thread.
**Branch:** a worktree created from `demos-2` after this brief's commit.
**Decisions:** D-10, D-12, D-13, D-14, **D-16**.
**Read first:** `docs/process.md`, `docs/decisions.md`, the entries above, this brief, `docs/demos.md`, `docs/design.md`.
Code: `demos/wobbly-planet/` (the reference for look and code), the other demos, `src/pages/demos/`,
`src/styles/demos.css`, `scripts/build-demos.mjs`, `scripts/demos-e2e.mjs`.

## Outcome

A visitor who opens any demo starts playing before reading, laughs or gets curious once, and then notices that the program
beside it is a page of ordinary Dart.

## The look

- One material per toy, named below. Flat or faceted colour, hard edges, real thickness: a side face, a hard offset shadow, a
  cut edge. Light comes from the upper left everywhere.
- Colours are the material's own, five or six per toy, chosen for it. Not the site's teal on a dark panel, not neon on black.
- Motion is physical: springs, weight, friction. Nothing moves for decoration while nobody touches it, apart from things that
  live or roll.
- Never: glow, blur, bokeh, gradient skies, sparkles, confetti, emoji, "score" as the only reward.
- No betting or anything like it, in what a toy does, how it looks or what it says: no bets, odds, stakes, favourites, jackpots, coins to win, casino boards (the owner, 2026-12-26). Peg drop is a wooden toy: its bins have no values.
- Sound where a thing would make one (wood, pads, notes), short and quiet, only after a click, with a visible mute.
- Look at your own pictures at every step, and ask of each: could this be a stock illustration or a tutorial's canvas example?
  If so, change it.

## Items

| ID | Toy |
|----|-----|
| D2-1 | **Wobbly planet** (three.js, low-poly clay). Exists. The dent under a resting pointer is less than half as deep; a press pushes deeper. **The moon is something to throw:** grab it, drag it, let go, and it flies under the planet's gravity, orbits if thrown well, and when it hits the planet it bounces, sends the ripple out and leaves a small crater that slowly fills. Left alone it goes back to a calm orbit. |
| D2-2 | **Koi pond** (pixi.js, cut paper) in place of Firefly jar, with a new folder `koi-pond`; the old one goes. Seen from above. Fish of cut paper with jointed bodies that bend as they swim, each with its own patches, casting a hard shadow on the pond's floor. Drop crumbs: they come, jostle, eat, grow a little and get braver; tap the water next to one and it darts away. Lily pads that drift and can be pushed. The body motion is the toy: spend the time there (a spine that follows the head, a tail that lags). |
| D2-3 | **Peg drop** (matter-js, painted wood). Pieces are turned wood with an end grain and a dark side. They stay where they land and pile up in the bins. Pegs give when hit and knock. Pegs can be dragged to a new place. **Turn it over:** the whole board turns upside down like an hourglass, and everything falls back through the pegs. No score. |
| D2-4 | **Sort race** (chart.js, enamel bars). Four algorithms at once on the same bars. The colour follows the bar's height on one smooth ramp, so an unsorted lane is a jumble and a sorted one reads as a ramp from across the room. **Shape the start yourself:** drag across the bars to draw any order you like, and all four sort what you drew. "Shuffled", "almost sorted" and "upside down" are ready to use, and which one finishes first changes with them. The visitor does not choose or predict a lane. Optional clicks whose pitch follows the bar. |
| D2-5 | **Find the city** (Leaflet and h3-js, printed map) in place of Hexagon map, folder `find-the-city`. A guessing game: the page names a city, you click the map. Each guess lays the H3 hexagon you hit, coloured from cold to hot by its distance, with the distance and a compass direction; six guesses, then the hexagon of the city itself. The grid gets finer as you get closer, so the last guesses are small hexagons. A round is under a minute. An atlas look: paper, ink, printed land, no dark mode map. About forty cities on every continent. |
| D2-6 | **Beat pad** (howler, rubber and moulded plastic). A sampler you would want to hold: pads with thickness that go down when hit, from the pointer, touch and keys. **Record** what you play into a two-bar loop that keeps going, drawn as marks on a strip that runs past a needle; play more on top, take the last layer off. One ready-made loop so that the first click already sounds good. |
| D2-7 | **Music box** (Tone.js, brass and wood) in place of Pocket sequencer, folder `music-box`. A flat disc with holes in rings; put a pin in a hole and it plucks a tooth of the comb as the disc turns past. Rings are notes of a scale in which everything sounds good together, plus two for a drum. Turn the disc by hand, forwards and backwards, and it plays at that speed; let go and it runs on. Three discs with tunes in the public domain or our own. |
| D2-8 | **Sticker wall** (konva, vinyl on a laptop lid). A dozen real sticker drawings made as vector paths, die-cut with a white edge, some of them jokes a Dart or JavaScript developer gets; no logo or character that belongs to somebody else. Picking one up peels it: it lifts at a corner, turns with the drag and casts a hard shadow, then is smoothed down where it is let go. Pull it off the edge to throw it away. Starts with three on the lid. **Save the picture** as a PNG. The layout is kept in the browser; the JSON box goes. |
| D2-9 | **The Demos page** shows each toy as a large picture taken from the real demo, with its name and one line. The home page shows the planet with a link to the demos. Pictures are made by `scripts/demos-e2e.mjs` and committed, small (AVIF or WebP, under 40 KB each), light on every theme. No video, no demo running outside its page. |
| D2-10 | **The demo page.** The toy comes first and is as large as the window allows; controls under it; the source beside it on a wide window and below on a narrow one. The planner has widened the column; judge it for each toy. Phone: the toy fills the width and can be played with a thumb without the page scrolling away. |
| D2-11 | **Text.** New titles, pitches, intros and notes in `demo.json`, one or two sentences each, plain, about what you can do; the notes stay about the bindings and are true of the new code. Load the `write-like-me` skill first. |
| D2-12 | **Checks.** Every `check.mjs` plays the new toy with real pointer events and asserts what the toy is about (a peg moved, the pile fell back, a guess gave the right distance, a loop repeated, a sticker is gone). Known trap: `package:web` types `clientX` and `clientY` as `int` while browsers send fractions for pointer events, so Dart throws; use `offsetX`/`offsetY` or read them as doubles, and test with fractional coordinates. Also run each toy at a device scale factor of 2 and with reduced motion. |
| D2-13 | **Light on small machines.** 60 frames a second at default settings in headless Chrome with CPU throttling of 4; nothing runs while the tab is hidden or the toy is off screen; no toy above 150 MB of memory after five minutes. Report the figures. The size budgets of D-14 hold. |
| D2-14 | **Docs.** `docs/demos.md` (the list, what was turned down), `docs/design.md` (one paragraph on D-16), `README.md` where it names demos. Redirects from the three old addresses. |

The Dart source is shown to visitors: aim for 150 to 250 lines, formatted, commented where a reader who knows Dart but not the
library would stop, no test hooks beyond one global that is already there for the library's own devtools. Helpers that every demo
repeats may move into a shared file only if the page can show it as well; otherwise keep them.

If a concept turns out dull when you play it, say so and try a better one in the same spirit; report what you changed and why.

## Order

D2-1 and D2-2 first, then **stop and report with pictures**: the owner judges the direction. The rest after that.

## Allowed dependencies

None beyond the libraries the demos already use.

## Non-goals (binding)

- Other pages' text and design, the generator page, deployment, the bindings.
- No git operations that change state.

## Acceptance

1. Every item done; `pnpm check`, `pnpm build`, `pnpm demos:test` and the full browser check pass, both compilers.
2. Pictures of every toy at rest and while being played, desktop and phone, listed with their paths.
3. The figures of D2-13.

## Planner rulings

**2026-12-26, while it was built.** The owner played the toys as they appeared. Their points, all fixed: the source beside a toy
has a fixed height and scrolls inside itself; Peg drop pours (round balls, paddle wheels, one gesture) instead of jamming;
hexagons no longer cover the map; the music box counts its pins after every change; the sort starts with a button; no betting
in any form.

**2026-12-26, review of the report (Opus 5.6).** Accepted, with the published dart_bindgen 2.0.1. Planner checks: all eight toys
and the pages looked at; the code panel ends level with its toy on every page at 1280, 1440 and 1920 pixels, and nothing
scrolls sideways on a phone; the full browser check in one run, 40 of 40, both compilers; the site builds and passes the guard.
Deviations accepted: three source files for three toys, Sticker wall's budget of 100 KB, `main.dart` up to 285 lines, a flat
sky behind the planet. Open: nobody has listened to Beat pad, Music box and Peg drop yet; fish overlap when they crowd; the
music box's holes are small for a thumb. A pull request to `main` now runs the deploy job without the upload.

## History
