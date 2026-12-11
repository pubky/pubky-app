import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ScreenshotMatcherOptions } from '@vitest/browser/context';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { expect, vi } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { THEME_CLASSES } from '@/config/theme';
import { TOOLTIP_DELAY_MS } from '@/config/ui';
import messages from '../../messages/en-US.json';
import { freezeNow } from './vrt.clock';
import { VRT_CAPTURE_MAX_SIZE, type VrtViewport } from './vrt.viewports';

export type VrtTheme = 'dark' | 'light';

export interface RenderForVRTOptions {
  viewport: VrtViewport;
  /**
   * Colour scheme to capture. Defaults to `dark` (the `:root` tokens). The
   * matching `.dark` / `.light` class is put on `<html>` the same way
   * next-themes does at runtime, so `dark:` and `light:` utilities apply.
   */
  theme?: VrtTheme;
}

export const VRT_ROOT_TESTID = 'vrt-root';

/**
 * Park the pointer at `(0, 0)` so the screenshot is free of `:hover` styles.
 *
 * Playwright leaves the cursor in the centre of the body by default. On a
 * small mobile viewport that can land on an action button, so the
 * screenshot captures the `:hover` state (e.g. `bg-brand/32` instead of
 * `bg-brand/16`). `page.unhover()` is not enough — it moves the cursor to
 * the body, which can still sit over a centre-screen button.
 *
 * Hover a throwaway 8×8 target at the corner, then remove it. Do not click
 * or move keyboard focus: click-outside handlers (QuickReply) would collapse
 * the card, and tests that need a focused field (expanded QuickReply) would
 * lose `:focus-within`.
 *
 * Without an explicit `timeout`, Vitest hands Playwright the time left on the
 * test budget, so a `hover()` stuck in its actionability retries (visible,
 * stable, receives events) only gives up ~100ms before the test does and the
 * `.catch` below cannot save the capture. `force` skips those checks and
 * still moves the pointer to the same point. The bound is generous on
 * purpose: a slow-but-working park must still land, or a mobile capture can
 * keep a `:hover` state from the previous pointer position.
 */
const CURSOR_PARK_TIMEOUT_MS = 5_000;

async function moveCursorToTopLeftCorner() {
  document.querySelectorAll('[data-vrt-cursor-target="true"]').forEach((el) => el.remove());
  const target = document.createElement('div');
  target.setAttribute('data-vrt-cursor-target', 'true');
  target.setAttribute('aria-hidden', 'true');
  target.style.position = 'fixed';
  target.style.left = '0';
  target.style.top = '0';
  target.style.width = '8px';
  target.style.height = '8px';
  target.style.opacity = '0.01';
  target.style.backgroundColor = 'transparent';
  target.style.pointerEvents = 'auto';
  target.style.zIndex = '10000';
  document.body.appendChild(target);
  try {
    await page
      .elementLocator(target)
      .hover({ force: true, timeout: CURSOR_PARK_TIMEOUT_MS })
      .catch(() => undefined);
  } finally {
    target.remove();
  }
}

const SHRINK_WRAPPED_DIALOG_TIMEOUT_MS = 5_000;
const SHRINK_WRAPPED_DIALOG_STYLE_ID = '__vrt_shrink_wrapped_dialog__';

/**
 * macOS WebKit reports the attachment lightbox (`sm:w-auto` inside the dialog's
 * flex centering wrapper) as an empty border box. `width: auto` and
 * `width: fit-content` both resolve to 0 there: every descendant is `width: 100%`
 * or `min-width: 0`, so nothing contributes an intrinsic width, while the
 * picture can still paint. Vitest's `toBeVisible()` only checks
 * `visibility: visible` and a non-empty `getBoundingClientRect()`, so the
 * assertion waits out the test. Other engines already shrink-wrap to the image
 * and must not be restyled, or their baselines move.
 *
 * When the open dialog's box is empty, pin its width to the loaded image's
 * intrinsic width (capped at 75vw, the carousel's desktop max). The rule lives
 * in a stylesheet so a later Radix render cannot wipe it.
 */
export async function settleShrinkWrappedDialog(dialog: Locator) {
  await vi.waitFor(
    () => {
      const el = dialog.element();
      if (!(el instanceof HTMLElement)) throw new Error('dialog content is not an element');
      if (dialogContentBoxVisible(el)) return;
      const width = shrinkWrappedDialogWidth(el);
      if (width === 0) throw new Error(`shrink-wrapped dialog has no intrinsic image width (${describeDialogBox(el)})`);
      applyShrinkWrappedDialogWidth(width);
      if (!dialogContentBoxVisible(el)) {
        throw new Error(`shrink-wrapped dialog box stayed empty at ${width}px (${describeDialogBox(el)})`);
      }
    },
    { timeout: SHRINK_WRAPPED_DIALOG_TIMEOUT_MS },
  );
}

function dialogContentBoxVisible(el: HTMLElement) {
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility !== 'visible') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && el.getClientRects().length > 0;
}

function shrinkWrappedDialogWidth(el: HTMLElement) {
  let natural = 0;
  el.querySelectorAll('img').forEach((img) => {
    natural = Math.max(natural, img.naturalWidth);
  });
  if (natural === 0) return 0;
  return Math.min(natural, Math.round(window.innerWidth * 0.75));
}

function applyShrinkWrappedDialogWidth(width: number) {
  let style = document.getElementById(SHRINK_WRAPPED_DIALOG_STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = SHRINK_WRAPPED_DIALOG_STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = `
    @media (width >= 40rem) {
      [data-testid='dialog-content'][data-state='open'][class~='sm:w-auto'] {
        width: ${width}px !important;
        min-width: ${width}px !important;
        flex-shrink: 0 !important;
        animation: none !important;
        transform: none !important;
        opacity: 1 !important;
        visibility: visible !important;
      }
    }
  `;
}

function describeDialogBox(el: HTMLElement) {
  const style = getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  const ancestors: string[] = [];
  let parent = el.parentElement;
  while (parent && ancestors.length < 5) {
    const parentStyle = getComputedStyle(parent);
    ancestors.push(
      `${parent.tagName} display=${parentStyle.display} visibility=${parentStyle.visibility} opacity=${parentStyle.opacity}`,
    );
    parent = parent.parentElement;
  }
  const images = Array.from(el.querySelectorAll('img')).map(
    (img) =>
      `complete=${img.complete} natural=${img.naturalWidth}x${img.naturalHeight} box=${Math.round(img.getBoundingClientRect().width)}x${Math.round(img.getBoundingClientRect().height)}`,
  );
  return `rect=${Math.round(rect.width)}x${Math.round(rect.height)} clientRects=${el.getClientRects().length} display=${style.display} visibility=${style.visibility} opacity=${style.opacity} transform=${style.transform} animation=${style.animationName} images=[${images.join('; ')}] ancestors=[${ancestors.join(' > ')}]`;
}

/**
 * Screenshot the iframe document so Radix Dialog portals on `document.body`
 * are included. Do not reparent those nodes into `vrt-root`: React still
 * thinks they live on `body`, and `removeChild` then throws NotFoundError
 * (and can leave the Vitest browser process hanging).
 *
 * Do not `vi.mock('radix-ui')` to retarget the portal either —
 * `importOriginal()` of that barrel can shift `oklch` brand green on
 * unrelated screenshots.
 */
export async function matchVrtFrameScreenshot(name: string, options?: ScreenshotMatcherOptions) {
  await moveCursorToTopLeftCorner();
  await waitForImagesReady(document.documentElement);
  await withCaptureScale(() => expect(page.elementLocator(document.documentElement)).toMatchScreenshot(name, options));
}

interface VrtElementCaptureOptions extends ScreenshotMatcherOptions {
  /**
   * Element to hold in `:hover` for the capture. The capture scale moves the
   * iframe out from under a pointer placed before it, so the hover is applied
   * inside the scaled frame and confirmed before the screenshot.
   */
  hover?: Locator;
}

const HOVER_READY_TIMEOUT_MS = 5_000;

/** Element-level counterpart of `matchVrtFrameScreenshot` (e.g. RepostHeader crops), at the same capture scale. */
export async function matchVrtElementScreenshot(
  locator: Locator,
  name: string,
  { hover, ...options }: VrtElementCaptureOptions = {},
) {
  await withCaptureScale(async () => {
    if (hover) {
      await hover.hover({ timeout: HOVER_READY_TIMEOUT_MS });
      const target = hover.element();
      await vi.waitFor(
        () => {
          if (!target.matches(':hover')) throw new Error(`VRT hover target lost :hover before capture (${name})`);
        },
        { timeout: HOVER_READY_TIMEOUT_MS },
      );
    }
    await expect(locator).toMatchScreenshot(name, options);
  });
}

/**
 * Scale the tester iframe down to fit `VRT_CAPTURE_MAX_SIZE` for the duration
 * of a capture, so every baseline keeps the same dimensions on every viewport
 * (desktop 1152x720, mobile 333x720, tablet 540x720, element crops likewise).
 * Vitest 5 has no capture-scale option and would store 1440x900 / 390x844 at
 * natural size.
 *
 * The transform sits on the `<iframe>` element in the parent document, not
 * inside the tested page: layout, media queries and every in-page coordinate
 * stay at the real viewport, so floating UI (popovers, tooltips) measuring
 * `getBoundingClientRect` during the capture is not repositioned. The iframe
 * comes from the parent realm, so an `instanceof` check from this realm would
 * always fail; hence the cast.
 */
async function withCaptureScale<T>(capture: () => Promise<T>): Promise<T> {
  const scale = Math.min(
    1,
    VRT_CAPTURE_MAX_SIZE.width / window.innerWidth,
    VRT_CAPTURE_MAX_SIZE.height / window.innerHeight,
  );
  const frame = window.frameElement as HTMLIFrameElement | null;
  if (scale === 1 || !frame) return capture();
  frame.style.transform = `scale(${scale})`;
  frame.style.transformOrigin = 'left top';
  try {
    return await capture();
  } finally {
    frame.style.removeProperty('transform');
    frame.style.removeProperty('transform-origin');
  }
}

interface VRTProvidersProps {
  children: ReactNode;
  viewport: VrtViewport;
  queryClient: QueryClient;
}

function VRTProviders({ children, viewport, queryClient }: VRTProvidersProps) {
  // The wrapper clamps the rendered tree to the requested viewport so
  // `locator.screenshot()` returns a viewport-sized image instead of the full
  // scrollable document height. The data-testid lets tests target this element
  // via `screen.getByTestId(VRT_ROOT_TESTID)` for a deterministic crop.
  const rootStyle: React.CSSProperties = {
    width: viewport.width,
    height: viewport.height,
    overflow: 'hidden',
  };

  return (
    <NextIntlClientProvider locale="en-US" messages={messages} timeZone="UTC">
      <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
        <QueryClientProvider client={queryClient}>
          <div data-testid={VRT_ROOT_TESTID} style={rootStyle}>
            {children}
          </div>
        </QueryClientProvider>
      </TooltipProvider>
    </NextIntlClientProvider>
  );
}

/**
 * Give the tester iframe focus in the parent document, as a user's page has.
 *
 * Vitest mounts a new iframe per test file and does not focus it, so the
 * parent can be left with `<body>` active, depending on the files before it.
 * In that state Firefox does not move focus into the child frame on a
 * Playwright mousedown: the click reaches the `<input>` but
 * `document.activeElement` stays `<body>`. Chromium and WebKit focus the frame
 * on that mousedown, so this only makes Firefox start from the same state.
 */
function focusTesterFrame() {
  if (window.frameElement && !document.hasFocus()) window.focus();
}

/** The iframe resize ack has no timeout of its own. A lost `viewport:done` must not consume the test. */
const VIEWPORT_READY_TIMEOUT_MS = 5_000;

export async function renderForVRT(ui: ReactNode, options: RenderForVRTOptions) {
  await withTimeout(
    page.viewport(options.viewport.width, options.viewport.height),
    VIEWPORT_READY_TIMEOUT_MS,
    () =>
      `VRT viewport timed out after ${VIEWPORT_READY_TIMEOUT_MS}ms (${options.viewport.width}x${options.viewport.height})`,
  );
  // Set explicitly on every render so a light capture never leaks into the
  // next (dark) test in the same browser document.
  const theme = options.theme ?? 'dark';
  for (const themeClass of THEME_CLASSES) document.documentElement.classList.toggle(themeClass, themeClass === theme);
  focusTesterFrame();
  await moveCursorToTopLeftCorner();
  freezeNow();
  mockMathRandom(0xdeadbeef);
  // Fresh QueryClient per test keeps cache state isolated; instantiating here
  // (rather than in the component body) avoids re-creation on every React render.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity, staleTime: Infinity },
      mutations: { retry: false },
    },
  });
  const screen = await render(ui, {
    wrapper: ({ children }) => (
      <VRTProviders viewport={options.viewport} queryClient={queryClient}>
        {children}
      </VRTProviders>
    ),
  });
  // Inter Tight is loaded in vrt.setup.ts before any test. This only covers a
  // face that starts loading with the render (font-display: block). An
  // unbounded `document.fonts.ready` can sit for the whole 30s test budget
  // on the first capture in a file; later captures find the font resident.
  await waitForFontsReady();
  // Images (mocked next/image → plain <img>, including SVGs like the header
  // logo) load asynchronously. `decode()` alone is not enough: it can reject
  // before the request finishes (we used to ignore that), or resolve before
  // layout/paint, which produced intermittent blank logos / brand marks in CI.
  // Wait until each <img> has successfully loaded pixels (`naturalWidth > 0`),
  // then decode + two animation frames so paint catches up. Broken assets fail
  // the test instead of becoming a blank baseline.
  const root = document.querySelector(`[data-testid="${VRT_ROOT_TESTID}"]`);
  if (root) {
    await waitForImagesReady(root);
    await waitForDynamicIconsReady(root);
  }
  return screen;
}

/** Faces are preloaded in setup; this only catches a load that starts with the render. */
const FONT_READY_TIMEOUT_MS = 5_000;

async function waitForFontsReady() {
  if (document.fonts.status === 'loaded') return;
  await withTimeout(
    document.fonts.ready,
    FONT_READY_TIMEOUT_MS,
    () => `VRT fonts timed out after ${FONT_READY_TIMEOUT_MS}ms (status=${document.fonts.status})`,
  );
}

/** Per-capture budget for lazily-loaded Lucide icon chunks. */
const DYNAMIC_ICON_READY_TIMEOUT_MS = 8_000;

/**
 * DynamicLucideIcon renders an empty, size-preserving `svg.lucide` while its
 * chunk loads. Capturing that frame would bake a blank icon box into the
 * baseline nondeterministically (whichever state the race happened to be in),
 * so wait until no icon under the root is still empty — a hung chunk fails the
 * test instead of becoming a blank baseline, matching the image policy above.
 */
async function waitForDynamicIconsReady(root: Element) {
  const hasPendingIcon = () => root.querySelector('svg.lucide:not(:has(*))') !== null;
  if (!hasPendingIcon()) return;

  let frame = 0;
  try {
    await withTimeout(
      new Promise<void>((resolve) => {
        const check = () => {
          if (!hasPendingIcon()) resolve();
          else frame = requestAnimationFrame(check);
        };
        check();
      }),
      DYNAMIC_ICON_READY_TIMEOUT_MS,
      () => `VRT dynamic icon timed out after ${DYNAMIC_ICON_READY_TIMEOUT_MS}ms (empty svg.lucide in capture root)`,
    );
  } finally {
    // The poll must stop on timeout too, or it keeps burning frames for the
    // rest of the page's life and slows every later capture in the file.
    cancelAnimationFrame(frame);
  }
}

export async function waitForImagesReady(root: Element) {
  const images = Array.from(root.querySelectorAll('img'));
  await Promise.all(images.map((img) => waitForHtmlImage(img)));
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

/** Per-image budget so a hung load/decode fails with the offending URL instead
 * of the whole test dying at the project `testTimeout` with no context. */
const IMAGE_READY_TIMEOUT_MS = 8_000;

/**
 * Wait until an <img> has loaded real pixels. Re-checks `complete` after
 * attaching listeners so a cached load cannot race past us. Load/decode
 * failures reject with the image URL so VRT never treats a blank mark as ready.
 */
async function waitForHtmlImage(img: HTMLImageElement): Promise<void> {
  const src = img.currentSrc || img.src || img.getAttribute('src') || '(unknown src)';
  await withTimeout(waitForHtmlImageReady(img, src), IMAGE_READY_TIMEOUT_MS, () => {
    const state = `complete=${img.complete} naturalWidth=${img.naturalWidth}`;
    return `VRT image timed out after ${IMAGE_READY_TIMEOUT_MS}ms (${state}): ${src}`;
  });
}

async function waitForHtmlImageReady(img: HTMLImageElement, src: string): Promise<void> {
  if (!img.complete) {
    await new Promise<void>((resolve, reject) => {
      const onLoad = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error(`VRT image failed to load: ${src}`));
      };
      const cleanup = () => {
        img.removeEventListener('load', onLoad);
        img.removeEventListener('error', onError);
      };
      img.addEventListener('load', onLoad);
      img.addEventListener('error', onError);
      // Cached images can flip to complete between the early check and the
      // listeners above; settle immediately so we neither hang nor double-fire.
      if (img.complete) {
        cleanup();
        if (img.naturalWidth > 0) resolve();
        else reject(new Error(`VRT image loaded without pixels: ${src}`));
      }
    });
  }

  if (img.naturalWidth === 0) {
    throw new Error(`VRT image loaded without pixels: ${src}`);
  }

  try {
    await img.decode();
  } catch {
    throw new Error(`VRT image failed to decode: ${src}`);
  }
}

/**
 * Preload static assets (e.g. logo SVGs) into the browser's image cache before
 * mounting. `waitForImagesReady` already waits for every `<img>` under the VRT
 * root, but a cold fetch racing the initial paint is what caused the
 * intermittent blank Pubky / Synonym / "a tether. company" logos in CI (see
 * `docs/visual-regression-testing.md`). Preloading first means the `<img>` the
 * component renders resolves from cache immediately, removing that race
 * instead of only reacting to it after the fact.
 */
export async function preloadImages(urls: readonly string[]) {
  await Promise.all(urls.map((url) => preloadImage(url)));
}

/**
 * Warm one URL into the image cache.
 *
 * The element is attached before `decode()`. Chromium can leave
 * `HTMLImageElement.decode()` pending on a detached SVG (the header logo), and
 * this helper had no timeout, so a stall became a generic 30s test timeout on
 * the first capture in a file. Later captures hit the cache. In-DOM `<img>`
 * nodes are still decoded strictly by `waitForImagesReady`.
 */
async function preloadImage(url: string) {
  const image = new Image();
  image.alt = '';
  image.setAttribute('data-vrt-preload', 'true');
  // Off-screen and removed before the caller renders, so it cannot affect the capture.
  image.style.position = 'fixed';
  image.style.left = '-10000px';
  image.style.top = '0';
  image.style.width = '1px';
  image.style.height = '1px';
  image.style.opacity = '0.01';
  image.style.pointerEvents = 'none';
  document.body.appendChild(image);
  try {
    await withTimeout(waitForPreloadImage(image, url), IMAGE_READY_TIMEOUT_MS, () => {
      const state = `complete=${image.complete} naturalWidth=${image.naturalWidth}`;
      return `VRT image preload timed out after ${IMAGE_READY_TIMEOUT_MS}ms (${state}): ${url}`;
    });
  } finally {
    image.remove();
  }
}

async function waitForPreloadImage(image: HTMLImageElement, url: string) {
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (image.naturalWidth > 0) resolve();
      else reject(new Error(`Failed to preload VRT image: ${url}`));
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Failed to preload VRT image: ${url}`));
    };
    const cleanup = () => {
      image.removeEventListener('load', finish);
      image.removeEventListener('error', fail);
    };
    image.addEventListener('load', finish);
    image.addEventListener('error', fail);
    image.src = url;
    if (image.complete) finish();
  });
  try {
    await image.decode();
  } catch {
    throw new Error(`Failed to decode preloaded VRT image: ${url}`);
  }
}

/** `next/dynamic` can take several seconds on CI. */
const MARKDOWN_EDITOR_READY_TIMEOUT_MS = 15_000;

/** Wait until the article editor chunk has mounted (textarea is in the DOM). */
export async function waitForMarkdownEditorReady(root: ParentNode = document) {
  await vi.waitFor(
    () => {
      const editor = root.querySelector('[data-testid="markdown-textarea"]');
      if (!editor) {
        throw new Error('Markdown editor did not hydrate');
      }
    },
    { timeout: MARKDOWN_EDITOR_READY_TIMEOUT_MS },
  );
}

/** Opens one of the article composer's tabs; the panels stay mounted, so the switch is immediate. */
export async function selectArticleComposerTab(name: 'Content' | 'Title' | 'Header' | 'Preview') {
  await page.getByRole('tab', { name }).click();
  await expect.element(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: () => string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message())), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

// VRT compares pixels, so random values must be stable across runs. This
// replaces Math.random with a seeded pseudo-random generator: it does not return
// the same number every time, but the sequence is identical on every test run
// when calls happen in the same order. In other words, calls are not “truly
// random”; given the seed and the call order, every return value is predictable
// ahead of time (deterministic / reproducible). For example, QuickReply
// component chooses a random placeholder prompt; without a stable sequence,
// text and line wrapping can change between screenshots.
// Vitest calls out random values as dynamic content that should be mocked:
// https://vitest.dev/guide/browser/visual-regression-testing#handle-dynamic-content
function mockMathRandom(seed: number) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
