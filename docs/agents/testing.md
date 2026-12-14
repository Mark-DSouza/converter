# Testing

The scripts live in `package.json`. This covers what they don't say.

## Pick the smallest run that answers the question

The full e2e suite is about 470 tests across four projects (phone and desktop, light and dark) and takes about 6 minutes. Most questions need far less:

| Question | Command | Time |
|---|---|---|
| Unit logic, types | `npm test`, `npm run typecheck` | seconds |
| Does this behaviour work? (while iterating) | `./scripts/e2e-docker.sh e2e/<name>.spec.ts --project=desktop-dark` | 12–40 s |
| Does it work everywhere? | the same spec without `--project` | 1–2 min |
| New screenshot baselines after a visual change | `./scripts/e2e-docker.sh --update-snapshots=changed -g "looks right"` | about 25 s |
| Everything, once, before opening the PR | `./scripts/e2e-docker.sh` | about 6 min |

- **e2e always runs in Docker**, through `scripts/e2e-docker.sh` (`npm run test:e2e`). Screenshot baselines are only valid from the pinned Playwright image, which CI also uses.
- **Screenshot tests are the ones named "… looks right"**, so `-g "looks right"` selects them and `--grep-invert "looks right"` skips them.
- **After updating baselines, review the changed PNGs** (`git status --short e2e/__screenshots__`). Each one should be explained by your change. The full run before the PR, and CI after it, confirm they hold, so a second verification run adds nothing.
- **Iterate on a desktop project.** The phone projects are about 30% slower. Run all four once the spec passes on one.
- **Use the default worker count.** Pass `--workers=2` only when another e2e run is going on the machine at the same time, for example from parallel worktrees.
- **The app is built and tested at the base path in `BASE_PATH`**, which defaults to `/` (the canonical Cloudflare host). CI builds and tests at both base paths in parallel: the `cloudflare` row at `/`, and the `github-pages` row at `/converter/` for the GitHub Pages mirror. A failing row uploads its report as `playwright-report-<row>`. To reproduce a `github-pages` failure locally, run `BASE_PATH=/converter/ ./scripts/e2e-docker.sh`.
- **One e2e run per checkout at a time.** Two runs in the same checkout overwrite each other's `test-results` and fail. Parallel runs from separate worktrees are fine.

## Writing e2e tests

- **Existing specs are the contract.** A change passes them unedited (see `CODING_STANDARDS.md`, Tests).
- **Tests run with reduced motion by default** (`reducedMotion: "reduce"` in `playwright.config.ts`): the static background frame and no micro-animations, which is also what screenshots capture. A motion test opts in inside `test.describe("with motion")` with `test.use({ reducedMotion: "no-preference" })`.
- **Wait on frames, not timeouts.** `e2e/animation-clock.ts` has `afterFrames` (wait for work the page queues for its next frame) and `freezeAnimations` (hold a transition on its first frame while the test reads it).
- **Motion tests are timing-sensitive.** Before calling one done, repeat it: `./scripts/e2e-docker.sh e2e/<name>.spec.ts -g "with motion" --repeat-each=8`.
- **The page has only two top-level landmarks, `banner` and `main`** (`background.spec.ts` checks this), so new page-level content goes inside `<main>`.
- **Prove a new test can fail.** Break the behaviour, show the test going red, then restore it. That before-and-after is the PR's evidence.
