# Coding standards

The Standards reviewer checks a diff against these. Each one is a judgement call that no tool makes for us; cite the heading when you flag one. Where the ticket explicitly asks for something these advise against, the ticket wins.

The visual direction and the redesign's hard constraints (AA in both themes, decorative layers hidden from assistive technology, no runtime dependencies) live in [ADR 0001](docs/adr/0001-instrument-visual-direction.md). A diff that contradicts it is a finding.

## Domain language

- **Names use [glossary](GLOSSARY.md) terms.** A new domain concept (a race, a BMI band) gets its glossary entry in the same change.
- **Domain values have domain types.** A BMI category is a `WhoCategory` or `AsianCategory`, not a `string`, everywhere it travels: lookup tables, callbacks, labels.

## One home per value

- **A value that TypeScript and CSS both use has one source.** Set it as a custom property from TS, or read it from CSS. When that's impractical, both sites carry a comment naming the other, e.g. `/* 40px: GROOVE_PX in scroll-scale.ts */`. Reviews flagged the BMI scale's 14–42 range, the ruler's 40 px grooves and the glow's position for being restated across files.
- **Tuning numbers are named constants**, kept with their siblings (`SECONDS_PER_HOUR` beside `SECONDS_PER_MINUTE`, `VIBRATION_MS` rather than `navigator.vibrate(4)`).
- **Colours and the focus ring come from the tokens in `:root`** (`--ink-3`, `--link`, `--focus-ring`...). A copied or slightly different value is a finding.
- **Sizes reuse the size already used for the same role.** Silkscreen labels are `0.62rem`, so a new label at `0.66rem` is a finding.

## Cards

- **A card looks up its elements once, when it is built** (as `bmiCard` does), so missing markup fails at startup instead of on first input.

## CSS

- **The base rules are the phone layout.** Grid placement for the desktop panel lives in the `@media (width >= 60rem)` block.
- **Reduced motion for a CSS animation is switched off in the stylesheet's `prefers-reduced-motion` block**, next to the others. JS checks the media query only for motion that JS drives.
- **A changed spacing or size that isn't self-explanatory carries a comment saying why**, like the one on `.cards`' bottom padding.

## Tests

- **Existing behaviour specs are the contract.** A change passes them unedited. Helpers therefore stay inside their own spec file. Sharing a helper across spec files waits for a ticket that is allowed to edit specs.
- **Test what the user perceives.** A focus ring is visible: at least 2 px and 3:1 against what's behind it, not just `outline-style: solid`. Contrast is measured against what's rendered behind the text (see `e2e/colophon.spec.ts`), not the flat page colour. The backdrop's vignette changes it, and axe (`e2e/accessibility.spec.ts`) reports text over the backdrop or a module as incomplete, not failed.
- **Every accessibility or layout-safety test is shown to fail.** The PR's evidence includes the mutation that turned it red. Aria snapshots match children partially, so a test that something is hidden needs `/children: deep-equal` (see `e2e/bmi-scale.spec.ts`).
