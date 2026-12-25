# Design

The visual rules of the site (D-10).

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
- **Demos.** A demo is a toy made of one material (D-16) and brings its own five or six colours, the same in both themes. Shapes
  are flat or faceted, with hard edges, a visible side and a hard shadow; the light comes from the upper left. No glow, blur
  or gradient. Only what lives, rolls or was touched moves. The page around the toy stays quiet: the toy at the left, as large
  as the window allows, and the source at the right, as high as the toy and scrolling inside itself.
