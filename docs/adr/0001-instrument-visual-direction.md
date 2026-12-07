---
status: accepted
---

# Instrument is the app's visual direction

Converter is being redesigned as a portfolio piece that has to impress in the first ten seconds on a phone, without changing how it works (#21). We prototyped three directions side by side (#22) and chose **Instrument**: the app looks like a piece of precision measuring hardware. Each card is a module on the device, the numbers are big readouts, the labels are silkscreened, and orange is the only accent colour. We chose it because it grows out of what the app is (units, scales, measurement), it rewards a close look, and it doesn't read as a generic AI-generated look. The prototype on the `design/prototypes` branch, at commit `b855945`, is the reference for everything below.

## The visual language

- **Typefaces.** Space Grotesk for readouts and input values, with tight tracking and tabular figures. JetBrains Mono, in small uppercase with wide tracking, for the silkscreen labels, units, scales and colophon. Both are self-hosted.
- **Logo, not type.** The page heading is a custom all-caps SVG wordmark, CONVERTER, drawn as heavy monoline strokes on a 40-unit grid. Four letters are instruments:
  - the C is a protractor arc with degree marks notched inside it
  - the O is an analog gauge whose needle tracks BMI on the BMI card's 14–42 scale
  - the V is a pair of dividers with a hinge screw
  - the T is a vernier caliper with a cut scale and an orange index mark

  The heading's accessible name stays "Converter". A small orange `C-01` model badge sits beside the logo. There is no tagline, legend or spec block: we tried all three and they took attention away from the logo.
- **Modules.** Cards are dark brushed panels with four screw heads and hairline borders. Each has a numbered mono header (`01 WEIGHT`, with the unit pair on the right). They are translucent (about 66% opaque, with a light 2 px blur), so the background trace shows through them. Inputs are recessed wells with an orange focus ring and an orange caret.
- **Desktop.** From 960 px the device widens into a two-column panel instead of a stretched phone column. Each module with results sits beside the modules it reads: BMI beside Weight and Height, Pace beside Distance. So reading and focus order stay the same as on a phone. Modules that share a row are the same height, so the panel's edges line up even where one module has spare faceplate.
- **BMI scale.** Under the readout there are two rows of WHO and Asian category bands. The current band is lit orange. An orange marker slides along a 14–42 ruler.
- **Background.** A dot graticule. An **electric-green phosphor trace** runs across it like an oscilloscope, with a fainter second trace lower down. The main trace sits in a clear gap between the logo and the first module, which the layout reserves on every screen. After load the trace stays fixed on screen and the modules scroll over it. Each conversion sends a burst along the trace. The BMI category only nudges its hue. Green is reserved for the trace; orange stays the colour of everything you interact with.
- **Scroll scale.** A vertical calibration ruler sits in the right gutter, with fixed grooves. An orange glow, masked to the ticks with a soft bloom, travels from near the top to near the bottom as the page scrolls. Each 40 px groove it crosses flares the glow and asks for a 4 ms vibration. Browsers only allow vibration after the visitor has tapped the page, and iOS doesn't support it at all.
- **Static frame.** The background is first a still frame drawn in CSS: the graticule and vignette, and the traces as a masked SVG waveform. It is the source of truth for the scene. The shader draws only the moving traces, over the CSS graticule, and its first frame is the static frame exactly, so the hand-over can't be seen. Under reduced motion, or without WebGL, the static frame stays. This is a finished design, not a placeholder. It is also what visual baselines capture.
- **Colophon.** "Built by Mark DSouza · offline · installable · 0 deps", in small uppercase mono. "Mark DSouza" links to the GitHub repository.

## Palette

Dark is the hero theme. Light is an instrument panel in daylight, designed on its own terms rather than inverted. Every text colour below passes WCAG AA on both the page and a module.

| Token | Dark | Light | Use |
|---|---|---|---|
| page | `#0d0d0b` | `#e8e5dc` | Page background and static frame base |
| ink | `#efeadd` | `#1c1b18` | Readouts, values, logo |
| ink-2 | `#b8b3a5` | `#47443d` | Card titles, secondary text |
| ink-3 | `#8a8577` | `#635f55` | Silkscreen labels, units, ticks |
| line | `#2c2b26` | `#cfcabd` | Hairlines, module borders |
| signal | `#ff5f1f` | `#b93a08` | Interactive accent: focus, active band, gauge needle, badge, scroll glow |
| trace | `#29ff6b` | `#0b8a45` | Background trace only (decorative) |

The light values are the starting point for #24 and can be tuned there, as long as every text colour stays at AA or above.

## Constraints

These carry over from #21 and apply to every redesign ticket:

- vanilla TypeScript, with no UI framework and no runtime JavaScript dependencies apart from self-hosted fonts
- still an offline, installable PWA
- WCAG AA in both themes
- labels, focus order, regions and screen-reader output unchanged; the existing behaviour tests are the contract
- Lighthouse at or near 100
- no intro, splash or input delay
- decorative layers (background, scales, ruler, logo details) hidden from assistive technology and never intercepting input

The background is one hand-written fragment shader of about 5 KB, with no graphics library. It starts after first paint, pauses while the tab is hidden, and falls back to the static frame.

## Considered options

- **Blueprint**, a technical drawing: cyan on navy, a drafting grid, dimension-line inputs and a title block. It was the strongest runner-up. Its all-mono type and line-only inputs made the numbers feel lighter and less like readouts, and the look leans towards a sci-fi HUD.
- **Aurora glass**: frosted cards over a flowing gradient. It was the control. It looks polished, but it is the most widely used look of 2024–26 and says nothing about measurement.
- **Phosphor terminal** and **Editorial** were rejected before prototyping. The terminal look turns into a gimmick quickly, and an editorial serif look struggles with dense numeric inputs.

## Consequences

- **The phone performance rule from #21 is reversed on purpose.** #21 said the shader should render at lower resolution and frame rate on phones. At about 0.6× resolution, 30 fps and default 16-bit (mediump) precision, the trace visibly stepped and pixelated as it moved. The shader now renders at the device's pixel density (capped at 2×), at full frame rate, with `highp` precision where available, and uses slope-corrected line distance. That costs more battery. Don't "optimise" it back without checking the trace on a real phone.
- **The shader follows the static frame.** It reads each trace's position and colour from the static frame's trace elements, so layout and theme stay in CSS and the light theme needs no shader variant. The waveform's shape (trace.svg's two harmonics), period and the low trace's offset, height and opacity are written into both trace.svg or the CSS and the shader: change them together. The prototype had the shader draw the whole scene, with the static frame a frozen shader frame. Drawing only the traces kept the shader small and made the static frame work without JavaScript.
- **The scroll scale is the one new runtime behaviour.** It is decorative feedback. It never changes values or focus, and it is absent from the accessibility tree.
