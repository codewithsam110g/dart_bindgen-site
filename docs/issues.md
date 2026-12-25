# Issues log

This lists problems found in hands-on testing or released builds, and which version or brief fixed each one. It's
documentation: work on a fix still goes through a brief in `milestones/`.

**Rules**

- IDs are `I-NN`, assigned in order and never reused.
- An entry gets **Found in** (a version or brief), **Platform** (or "all"), a short symptom, and **Status**: `Open`,
  `Fixed`, `Won't fix` (with the reason) or `Duplicate of I-NN`.
- When a cause is found, it's appended to the symptom as **Cause (brief-id):** …, so the entry tells the whole story.
- No private data or identifying details in an entry: describe the kind of data involved.

## Log

| ID | Found in | Platform | Symptom | Status | Fixed in |
|----|----------|----------|---------|--------|----------|
| I-01 | DEMO-1 (Hexagon map) | all | A demo's import path contains the package manager's folder (`.pnpm/@types+geojson@7946.0.16/...`), so it depends on how the typings were installed. **Cause:** generator RS-30. Goes away when the demo uses the released `bindgen_types_leaflet` package. | Fixed | DEMO-2 (Find the city does not import it) |
