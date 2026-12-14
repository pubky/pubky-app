# Visual Regression Testing (VRT)

VRT renders a component in a real browser (Playwright via `@vitest/browser`),
screenshots it, and pixel-compares against a committed baseline. It catches
layout/style/responsive/cross-OS regressions — not functional bugs (use unit /
interaction tests for those).

- Test files: `*.vrt.test.tsx` (the `vrt` Vitest project in `vitest.config.ts`).
- Setup (once per machine, and after a Playwright bump): `npm run test:vrt:setup`
  downloads the browsers; on Linux it also installs apt libraries via `sudo`
  (`npx playwright install --with-deps chromium firefox` is enough there, see
  below).
- Run: `npm run test:vrt`. Update baselines: `npm run test:vrt:regenerate-baseline`.
- Orphan check: `npm run test:vrt:check-baselines` (also in Code Quality CI).
- Baselines: `__screenshots__/<file>/<name>-<browser>-<platform>.png`, one per
  browser × platform: chromium and firefox on darwin and linux, webkit on darwin
  only. Nobody browses with WebKit on Linux, so `vitest.config.ts` omits the
  webkit instance when `process.platform === 'linux'` and there are no
  `*-webkit-linux.png` files; do not add them.
- Harness: `src/test-utils/vrt.tsx` (`renderForVRT`, `matchVrtFrameScreenshot`,
  `matchVrtElementScreenshot`), `vrt.setup.ts` (global mocks), `vrt.clock.ts`,
  `vrt.viewports.ts`, `vrt.scroll.ts` (`scrollElementToEnd`).
- Reference example: `src/test/vrt/feed/Home.vrt.test.tsx`.
- Run one browser only: `npx vitest run --project "vrt (chromium)"` (CI runs one
  job per browser this way).
- `patches/@vitest+browser+*.patch` (applied by `patch-package` on install) bounds
  two orchestrator waits upstream leaves open-ended: the tester iframe `load` in
  `prepareIframe` and the post-`ack:` `response:` wait in `sendEventToIframe`.
  When a starved browser never fires either, the run hangs forever with no output
  (seen on macOS WebKit CI); the patch turns it into a fast, attributed per-file
  failure. Upstream: vitest-dev/vitest#11243 and #10791. Drop the patch once
  `@vitest/browser` ships the fix.

## Writing a test

```tsx
await renderForVRT(<Component />, { viewport: VRT_VIEWPORT_DESKTOP });
await matchVrtFrameScreenshot('name-desktop');
```

`renderForVRT` wraps the tree in a viewport-clamped root (the screenshot is
exactly the viewport, not full scroll height), freezes the clock, seeds
`Math.random`, and waits for fonts + successfully loaded images. Mock every
data dependency (store/hook/fetch/router) so the pixels are deterministic.

Captures are dark by default. Pass `theme: 'light'` to capture the light
theme (the harness sets the `.dark` or `.light` class on `<html>` per render,
exactly as next-themes does, so `dark:` and `light:` utilities apply). Light coverage is deliberately limited to a few core
signed-in surfaces — Home feed, Hot and the own-profile posts tab, plus two screens the social v1 migration added (the
`/settings/edit` migration note and the database version-conflict screen), desktop + mobile,
named `<surface>-light-<viewport>` — not a duplicate of every dark baseline. A surface `ThemeProvider` forces dark (a
signed-out route, or no one signed in) gets no light capture: it would show a theme no one sees. That is why the
`/migration` states are captured dark only.

## Capture dimensions

Every capture is scaled down to fit `VRT_CAPTURE_MAX_SIZE` (`vrt.viewports.ts`,
1280x720) by `min(1, 1280/width, 720/height)`: desktop 1440x900 is stored at
1152x720, mobile 390x844 at 333x720, tablet 768x1024 at 540x720, and element
crops by the same factor as their viewport. A viewport that already fits is
stored at natural size. These are the dimensions the baselines have had since
Vitest 4, whose 1280x720 headless window produced them; Vitest 5 sizes the
window to the viewport and has no capture-scale option.

`withCaptureScale` in `vrt.tsx` applies the scale as a `transform` on the
tester `<iframe>` (`window.frameElement`) for the duration of the capture
only. Nothing inside the tested page changes: layout, media queries and
in-page coordinates stay at the real viewport. Do not move the transform into
the page (e.g. onto `<html>`): popovers and tooltips measure
`getBoundingClientRect` and would reposition mid-capture. A mobile width
scales to a fractional raster width (390 → 332.7px), so the last column of
mobile baselines is a blend whose exact colour depends on the browser version.

Always capture through `matchVrtFrameScreenshot` (frame) or
`matchVrtElementScreenshot` (element). ESLint rejects a raw
`toMatchScreenshot` in `*.vrt.test.tsx`, which would store a natural-size PNG
no baseline has.

## Determinism

Renders should be as close to identical as possible every run, on every OS.
`vitest.config.ts` sets a small `toMatchScreenshot` tolerance
(`comparatorOptions.allowedMismatchedPixelRatio: 0.001`, i.e. 0.1%) so residual
sub-pixel anti-aliasing noise between runs/environments is not treated as a
regression. This tolerance is shared by comparison (`npm run test:vrt`) and
regeneration (`--update`): `--update` only rewrites a baseline when a capture
differs by more than the ratio, which is what keeps regeneration diffs limited
to genuinely-changed surfaces. The trade-off is that a visual change under 0.1%
of pixels won't be flagged — still pin every deterministic source below so real
diffs stand out:

The comparator also has a per-pixel `threshold`, set to `0.05` (the pixelmatch
default is `0.1`). A pixel counts as mismatched only when its YIQ colour delta
exceeds `35215 × threshold²` (about 88), and anti-aliased pixels are never
counted. At `0.1` (about 352) a page background changing from `#eeeef6` to
`#ffffff` (delta about 134) passed across 98% of the page; at `0.05` it fails,
while a uniform grey shift of up to about 13 levels still passes. Content
fainter than that — e.g. very low-contrast artwork on the near-black
background — is still not guarded, and `--update` will not rewrite a baseline
whose only change is in such content. To refresh those baselines, delete the
PNGs first so they are regenerated from scratch.

- **Async data** — mock the hook/controller to a fixed value. An unmocked fetch
  resolves differently per run/region. This is the #1 cause of flakiness.
- **Time** — `renderForVRT` calls `freezeNow()`; mock any relative-time hook to
  the stable formatter in `vrt.clock.ts`.
- **Waits** — every wait in the harness is bounded (`fonts`, viewport ack,
  image preload/decode, dynamic icons, cursor park, sentinel intersection) and
  rejects with a message naming the wait, so a stall is never reported as a generic
  `Test timed out in 30000ms`. An untimed `document.fonts.ready` or
  `image.decode()` has no limit at all, and a Playwright action without
  `timeout` is given whatever is left of the test budget by Vitest, so its
  `.catch` runs too late to help. Inter Tight is loaded in `vrt.setup.ts`
  before the file's tests, so the first capture does not pay that cold start.
  Do not add an unbounded `await` inside a test. Bounded waits still add up:
  a surface whose first capture legitimately runs long on a busy macOS runner
  (the `next/dynamic` markdown editor, the Collections overview) gets its own
  `it`/`describe` timeout rather than a change to the project `testTimeout`.
- **Programmatic scroll** — `element.scrollTop = element.scrollHeight` does
  scroll the element. WebKit can still miss the next page. A write taken
  before layout finishes clamps above the sentinel. The viewport
  `IntersectionObserver` that `useInfiniteScroll` uses can also deliver late
  for an overflow list, and later again when that list sits in a transformed
  popover. The list's load debounce, 300ms for taggers, then no longer fits
  in `expect.poll`'s default one second, so the row count stays on the
  previous page (`expected 50 to be 51`). Paging tests scroll with
  `scrollElementToEnd` from `vrt.scroll.ts`. It writes the position after a
  layout read, again on the next frame, and waits until a real
  `IntersectionObserver` reports the sentinel (or the sentinel has unmounted).
  Calling `observe()` schedules a document-wide intersection update, which
  flushes an observer that missed the programmatic scroll. The following
  `expect.poll` measures the page load, including that debounce, rather than
  the missed observation. The
  sentinel defaults to the descendant whose `data-testid` ends in `sentinel`;
  pass `{ sentinel }` when the node has no such id (the Cards feed). The wait
  is bounded at 2 seconds. A timeout names the scroll position and how far
  the sentinel overlaps the scroller.
- **Randomness** — `Math.random` is seeded by the harness, so name generators
  and placeholders stay stable.
- **Images** — `next/image` is mocked to a plain `<img>` in `vrt.setup.ts` (the
  browser runtime has no Next image optimizer, so the real component 404s).
  `renderForVRT` waits until each `<img>` has real pixels (`naturalWidth > 0`),
  then `decode()`, then two animation frames so SVG/logo paint cannot race the
  screenshot. Each image has a short timeout that rejects with the URL (and
  `complete` / `naturalWidth`) so a hung load is not mistaken for a generic
  test timeout. Load/decode failures reject with the image URL — broken assets
  must not become blank baselines. Swallowing `decode()` alone was not enough
  and caused intermittent blank header logos. Intentionally absent artwork
  should be mocked out of the tree rather than left as a broken `<img>`.
  **CSS `background-image` is not covered by that wait** — covers and other
  decorative backgrounds settle only via `toMatchScreenshot` retries unless
  you preload them first. Always `preloadImages(...)` (exported from
  `src/test-utils/vrt.tsx`; decodes via `new Image()`) for any CSS background
  URLs the surface paints, the same way Collections VRT does for card/hero
  covers before `renderForVRT`. Static `<img>` assets (e.g. logo SVGs) are
  covered by the wait, but a cold fetch can still race the initial paint —
  `preloadImages(...)` them too when a surface has flaked on a specific asset
  (see the Landing VRT's header/brand logos).
- **App chrome** — the header nav (Home, Hot, Shop, Collections, Settings,
  avatar) renders synchronously from the auth store mock and the runtime-config
  defaults, so it needs no wait. An auth snapshot passed to
  `createZustandLikeHook` that omits `session` is read as `null`, the store's
  signed-out value (`authInitialState`), so DialogLocksAuth can mount from the
  post menu. The own-profile sidebar's **Unlocked** row is the exception:
  `useUnlockedList` reads the reader's `/priv` from the
  homeserver and shows a spinner until that read settles. `vrt.setup.ts` mocks
  it to a settled empty read (count `0`) for every file, so no capture depends
  on whether a real request has failed yet. Mock any other hook that does IO
  for chrome the same way, in the shared setup, not per test. Note that a
  chrome change under the 0.1% tolerance (one 48px icon button, one sidebar
  row) does not fail existing baselines and `--update` does not rewrite them;
  delete the affected PNGs so they are regenerated with the new chrome.
- **Pubky Passport and popups** — "Continue with Google" renders only once
  `usePassportEligibility` resolves `enabled`, which needs an HTTPS page, so the
  real hook never enables it on the http VRT server. `vrt.setup.ts` mocks it to
  `enabled` and stubs `usePassportAuth` to an idle attempt, so no capture opens
  the Passport popup or polls the relay. To capture the waiting state, either
  override `usePassportAuth` with a pending stand-in (see
  `onboarding/Join.vrt.test.tsx`), or restore the real hook with
  `importOriginal()` and stub sign-in at the `AuthController` boundary so the
  real auth hooks drive the states (see `auth/SignInPage.vrt.test.tsx`). For
  that second path `vrt.setup.ts` also replaces `window.open` with an inert
  popup that never closes or navigates, so the click leaves the page waiting
  without opening a live third-party origin. A Ring request that always
  resolves to one fixed URL makes the QR matrix identical on every run and OS.
- **Avatars** — VRT profile fixtures use `image: null` so every avatar renders
  `FacehashAvatar`. `vrt.setup.ts` sets `globalThis.__VRT__` and stabiliser CSS;
  `FacehashAvatar` disables blink, 3D tilt, and hover when that flag is set.
- **vi.mock + import order** — factories are hoisted; keep the
  `eslint-disable simple-import-sort/imports` header so `eslint --fix` can't
  reorder imports into a TDZ crash. Don't reference a top-level `const` inside a
  `vi.mock` factory (it's hoisted above the const) — inline the literal.

## Render like the real app

A template alone misses chrome the root layout adds. Onboarding pages render
under `<Header />` (the step bar), mounted by `src/app/layout.tsx`. Render that
wrapper in the test and mock what it reads (`usePathname`, `useAuthStore`,
`usePublicRoute`) so the screenshot matches what the user sees.

## Limitation: can't capture a page taller than the screen

A page taller than the viewport is cropped at the fold — the bottom is not in
the baseline. `toMatchScreenshot` takes an element (locator) screenshot, which
can't do full-page capture, and a headless browser doesn't rasterize offscreen
content anyway. Growing the viewport doesn't help: an oversized initial viewport
makes the browser scale the whole screenshot by an env-dependent factor, which
breaks the cross-OS comparison.

**What to do:** accept the viewport crop (every other VRT here does), or capture
a tall page section by section (header / card / footer as separate captures).

See [Vitest Discussion #7749](https://github.com/vitest-dev/vitest/discussions/7749).

## Limitation: dialogs portal to `document.body`

Radix `Dialog.Portal` mounts overlay + content on `document.body`, outside
`[data-testid="vrt-root"]`, so an element screenshot of the VRT root would miss
them.

Do **not** `vi.mock('radix-ui')` to retarget the portal. `importOriginal()` of
that barrel pulls in every Radix primitive (including `Slot`, used by every
`Button`) and can shift `oklch` brand green on unrelated screenshots — often
only on some browser/OS pairs, so it looks random. The onboarding Finish / Pay
Once buttons are a typical false positive.

Do **not** move portal DOM nodes into `vrt-root` either. React still thinks they
live on `document.body`; the next commit then throws `NotFoundError` from
`removeChild` and can leave the Vitest browser process hanging
(`close timed out after 10000ms`).

Instead, screenshot the iframe document with `matchVrtFrameScreenshot()`
(exported from `vrt.tsx`) so overlay + content on `body` are in the crop.
Query dialog contents with `page.getBy…` from `vitest/browser`, not the render
`screen` (which is scoped to `vrt-root`). Production `Dialog.tsx` stays
unchanged.

## Gotcha: Playwright cursor position can trigger `:hover` states

Playwright's default pointer position can land on interactive elements inside a
small mobile viewport, especially when the browser window is larger than the
VRT viewport. The screenshot then captures the `:hover` state instead of the
resting state (e.g. `bg-brand/32` instead of `bg-brand/16`), producing a brighter
button on some browser/OS pairs but not others. This looks like a random colour
shift but is actually cursor position.

`page.elementLocator(...).unhover()` moves the pointer to `document.body`, but
on a small viewport the body centre can still be over a button, so the issue
may persist.

`renderForVRT` and `matchVrtFrameScreenshot` instead create a temporary 8x8
transparent target at the top-left corner of the viewport, hover it to move the
pointer to `(0, 0)`, and then remove the target so it cannot block interactions
or affect the screenshot. The helper does not click or move keyboard focus —
click-outside would collapse QuickReply, and a focused composer would lose
`:focus-within`. The baseline is always free of accidental `:hover`. If a test
moves the cursor by clicking, use `matchVrtFrameScreenshot()` (or call the helper
again) before the final screenshot.

To capture a `:hover` state, pass the target to the capture instead of hovering
first: `matchVrtElementScreenshot(crop, name, { hover: target })`. The capture
scale moves the iframe, so a pointer placed before it no longer sits over the
target and the next hit test drops `:hover` (Chromium always, WebKit sometimes).
The helper hovers inside the scaled frame and waits for the target to match
`:hover` before the screenshot.

Expanded QuickReply tests click the textarea again after the expand motion so
the field stays focused. Product CSS then hides the prompt
(`focus-within:[&_textarea::placeholder]:opacity-0`); VRT already sets
`caret-color: transparent` and `transition: none` on `::placeholder`, so the
capture is an empty focused input with no caret and no prompt.

## Artifact: sub-pixel seams on segmented elements

A baseline may show thin tick lines that you don't see in your real browser.
Example: the onboarding progress bar (`molecules/ProgressSteps`) is 5 adjacent
`<div>` segments (`gap-0`), each with its own fill; the seams between them show
as faint notches.

Cause: the test renders at a lower device-pixel-ratio than a retina display, so
adjacent elements anti-alias at the boundary instead of blending. Not a CSS bug
— a rasterization artifact of any element built from abutting pieces.

**Accept it in the baseline.** It reproduces identically every run, so it doesn't
cause flakiness or hide regressions.

## Updating baselines

`test:vrt:regenerate-baseline` (`--update`) updates **every** baseline that runs,
ignoring a path argument — so it silently rewrites unrelated baselines with your
machine's render. To update only your files:

```bash
npx vitest run --project vrt <path-to-your-dir-or-file> --update
```

After any `--update`, run `git status` and revert baselines you didn't intend to
touch (`git checkout -- <path>`). Pre-existing cross-machine drift (a baseline
that fails on your Mac with the code reverted) is not yours to re-baseline.

When you rename or delete a `*.vrt.test.tsx` file, `git mv` (or `git rm -r`) its
`__screenshots__/<file>/` folder in the same change. Vitest does not prune
stale folders; `npm run test:vrt:check-baselines` fails if a screenshot folder
has no sibling test file.

Prove a hypothesis on one test before regenerating many. If a shared helper
(`vrt.tsx` / `vrt.setup.ts`) changes, re-run one image and eyeball it first.

## CI baseline update workflow

Actions → **VRT Update Baselines** → run on the branch whose code you want
baselined.

| Triggered from | Commit target                                    | Pull request                    |
| -------------- | ------------------------------------------------ | ------------------------------- |
| `dev`          | `vrt-update-baselines` (reset from latest `dev`) | Opens PR → `dev` if none exists |
| Feature branch | Same feature branch                              | None                            |
| `master`       | —                                                | Workflow fails (do not use)     |

The workflow never commits directly to `dev` or `master`. It regenerates in one
job per OS × browser (`ubuntu-latest` × chromium, firefox; `macos-latest` ×
chromium, firefox, webkit), merges every job's `*-<browser>-<platform>.png`
artifact, then commits the combined result. `vrt.yml` uses the same matrix for
the checks.

Linux jobs run inside the official Playwright image
(`mcr.microsoft.com/playwright:v<version>-noble`, resolved from the `playwright`
entry in `package-lock.json`), so browsers and system libraries never install
per run. The image's fonts differ from the bare runner, which is why Linux
baselines must come from that image, not from a local Linux machine.

Only baselines that changed are committed: `--update` leaves matching baselines
untouched on disk (within the tolerance above), and the commit step stages via
`git add` + `git diff --staged --quiet`, so a run with no visual changes makes no
commit and opens no PR. Changed files are committed in batches through the
GraphQL `createCommitOnBranch` mutation (GitHub-signed, so `dev`'s
required-signatures rule holds): one request per 20 MiB of baselines, which is
one commit for a normal regeneration.

**PR CI does not run VRT.** `vrt.yml` has no `pull_request` trigger, so a change that
shifts pixels on a covered surface is not caught by the PR checks. Say so in the PR and
dispatch this workflow; do not commit baselines produced locally by
`npm run test:vrt:regenerate-baseline`.

**CI is the source of truth.** Because pixel rendering differs between a local
machine and the GitHub runners, baselines must be generated by this workflow, not
committed by hand. The first run after adopting this workflow regenerates every
baseline (locally-made baselines never match the runners) — merge that one large
PR to make the runners the baseline owner. Subsequent runs then only touch
surfaces that genuinely changed.
