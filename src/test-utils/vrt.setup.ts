/// <reference types="vite/client" />

// Intentional import order — see comments below. Do not let `eslint --fix` reorder these imports.
/* eslint-disable import/first, simple-import-sort/imports */

// `process` does not exist in a real browser. App modules (e.g. `@/libs/logger`,
// `@/libs/env`) read `process.env.*` at module load, so polyfill BEFORE any
// imports that touch the app graph. Only fields without a Zod default in
// `src/libs/env/env.ts` are set here — everything else falls through to the
// schema default and stays in sync automatically. Do not paste real config
// values here; this file is committed.
(globalThis as { process?: { env: Record<string, string | undefined> }; __VRT__?: boolean }).process ??= {
  env: {
    NODE_ENV: 'test',
    VITEST: 'true',
    NEXT_PUBLIC_APP_VERSION: '0.0.0-test',
  },
};
(globalThis as { __VRT__?: boolean }).__VRT__ = true;

// Load Tailwind + design tokens. Without this, every screenshot collapses to an
// unstyled blank page and the baseline is useless.
import '@/app/globals.css';

import { afterAll, vi } from 'vitest';
import { cdp, server } from 'vitest/browser';
import type { UsePasskeyAuthReturn } from '@/hooks/usePasskeyAuth/usePasskeyAuth.types';
import type { UsePassportAuthReturn } from '@/hooks/usePassportAuth/usePassportAuth.types';
import type { PassportEligibility } from '@/hooks/usePassportEligibility/usePassportEligibility.types';
import type { UseUnlockedListResult } from '@/hooks/useUnlockedList/useUnlockedList.types';
import { asOpaque } from '@/test-utils/type-assertions';

// Stabilize cross-OS / cross-run rendering for visual snapshots.
// Applied once per test file at setup time.

// 1. Disable animations, transitions, and caret blinking — these are the
//    most common causes of flaky pixel diffs. `*` does not match
//    pseudo-elements; list `::placeholder` so the 150ms composer prompt
//    fade cannot race a focused capture.
// 2. Hide the and document scrollbars (OS-dependent gutter)
// 3. Freeze facehash avatars — disable 3D tilt, blink, and hover transitions
//    (see FacehashAvatar `__VRT__` props) so GPU rasterisation is identical
//    across local runs and CI.
const stabilizerCss = `
  *, *::before, *::after {
    transition: none !important;
    animation: none !important;
    caret-color: transparent !important;
  }

  *::placeholder {
    transition: none !important;
    animation: none !important;
  }

  [data-facehash],
  [data-facehash-face] {
    perspective: none !important;
    transform: none !important;
    transform-style: flat !important;
  }

  html,
  body {
    overflow: hidden !important;
    scrollbar-gutter: auto !important;
    scrollbar-width: none !important;
  }

  html::-webkit-scrollbar,
  body::-webkit-scrollbar {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
  }
`;
const styleEl = document.createElement('style');
styleEl.id = '__vrt_stabilizer__';
styleEl.textContent = stabilizerCss;
document.head.appendChild(styleEl);

// 2. Mock next/font/google so the build doesn't try to download fonts at test
//    time (next/font's runtime is server-only). Inter Tight is loaded from a
//    local npm package below so the screenshot matches the real app instead
//    of falling back to the system sans-serif.
vi.mock('next/font/google', () => ({
  Inter_Tight: vi.fn(() => ({
    variable: '--font-geist-sans',
    className: 'inter-tight',
  })),
}));

// 2b. Mock next/image with a plain <img>. next/image rewrites `src` to the
//     `/_next/image?url=...` optimizer endpoint, which has no server in the
//     vitest browser runtime, so every image 404s and renders as a broken-image
//     box (cross-OS-flaky glyph + wrong layout). A plain <img> lets Vite serve
//     the asset straight from `public/` (string src) or the bundled module
//     (static import), so screenshots show the real artwork deterministically.
//     Mocking next/image to a plain <img> is the pattern Vercel recommends for
//     tests: https://github.com/vercel/next.js/discussions/32325
import { createElement } from 'react';

vi.mock('next/image', () => ({
  __esModule: true,
  // Forward only the props a plain <img> understands; next-specific props
  // (priority, quality, loader, placeholder, sizes, unoptimized, …) are
  // intentionally dropped so React doesn't warn about unknown DOM attributes.
  default: ({
    src,
    alt,
    width,
    height,
    fill,
    className,
    style,
    onLoad,
    onError,
    tabIndex,
    onFocus,
    onBlur,
    'aria-describedby': describedBy,
  }: Record<string, unknown>) => {
    // Static imports resolve to `{ src, width, height }`; string srcs pass through.
    const resolvedSrc = typeof src === 'object' && src !== null ? (src as { src: string }).src : src;
    // `fill` makes next/image absolutely cover its positioned parent. Like the
    // real component, set only position/size here: object-fit stays with the
    // component's className (`object-contain` / `object-cover`) so VRT renders
    // what the app renders.
    const fillStyle = fill ? { position: 'absolute', inset: 0, width: '100%', height: '100%' } : undefined;
    return createElement('img', {
      src: resolvedSrc,
      alt: alt ?? '',
      width: fill ? undefined : width,
      height: fill ? undefined : height,
      className,
      tabIndex,
      onFocus,
      onBlur,
      'aria-describedby': describedBy,
      // Media layouts rely on natural dimensions and error fallbacks.
      onLoad,
      onError,
      style: { ...(fillStyle ?? {}), ...((style as object) ?? {}) },
    });
  },
}));

// 2c. Settle the own-profile sidebar up front. `useUnlockedList` (mounted by
//     `ProfilePageContainer` for the signed-in user) reads the reader's `/priv`
//     from the homeserver; the per-file auth mocks supply a session, so without
//     this it issues a real request from the VRT browser. The Unlocked row then
//     shows a spinner until that request fails, and whether a capture lands
//     before or after that is timing. Resolve it synchronously as a successful
//     empty read so every capture shows the same settled chrome: the row with a
//     count of 0, like the other rows. A file that needs items overrides this
//     with its own `vi.mock` (test-file mocks win over setup mocks).
vi.mock('@/hooks/useUnlockedList/useUnlockedList', () => {
  const settled: UseUnlockedListResult = { items: [], count: 0, isLoading: false, isError: false };
  return { useUnlockedList: (): UseUnlockedListResult => settled };
});

// 2d. Pubky Passport ("Continue with Google") renders as in production but
//     never reaches Google. Eligibility needs an HTTPS page, so the real hook
//     only ever reports `'pending'` or `'disabled'` on the http VRT server and
//     every surface would drop its Google option: resolve it to `'enabled'`.
//     The attempt hook opens a Passport popup and polls the HTTP relay, so it
//     is an idle attempt that never starts. A file that captures the waiting
//     state either overrides it with a pending stand-in (`onboarding/Join`) or
//     drives the real hook with `AuthController` stubbed (`auth/SignInPage`).
//     The real hook opens the popup from the click, so `window.open` returns an
//     inert popup that never closes or navigates: no live origin enters the run
//     and the attempt stays waiting for as long as the capture needs. A file
//     that needs a blocked popup overrides it with `vi.spyOn(window, 'open')`.
vi.mock('@/hooks/usePassportEligibility/usePassportEligibility', () => ({
  usePassportEligibility: (): PassportEligibility => 'enabled',
}));
vi.mock('@/hooks/usePassportAuth/usePassportAuth', () => {
  const idle: UsePassportAuthReturn = { startPassportAuth: () => undefined, isPending: false };
  return { usePassportAuth: (): UsePassportAuthReturn => idle };
});
// Stub passkey readiness alongside Passport so `SignInContent` never invokes
// native `PublicKeyCredential.getClientCapabilities()` IPC on macOS WebKit.
// Desktop VRT viewports always resolve to this unsupported idle state.
vi.mock('@/hooks/usePasskeyAuth/usePasskeyAuth', () => {
  const unsupported: UsePasskeyAuthReturn = {
    isSupported: false,
    isReady: false,
    shouldRequestHintNow: () => false,
    resetPasskeyReady: () => undefined,
    startPasskeyAuth: () => undefined,
    continuePasskeyAuth: () => undefined,
    needsTap: false,
    isPending: false,
  };
  return { usePasskeyAuth: (): UsePasskeyAuthReturn => unsupported };
});

const inertPopup = asOpaque<Window>({
  closed: false,
  close: () => {},
  focus: () => {},
  postMessage: () => {},
  location: { assign: () => {}, replace: () => {} },
});
window.open = () => inertPopup;

// 2e. Force a GC after every file on Chromium. Chromium keeps a 2 MiB
//     shared-memory block per 304-revalidated script load until a forced GC
//     (vitest-dev/vitest#9437), and each file's iframe re-validates the module
//     graph, so a long run exhausts it and the browser connection closes
//     between files. Vitest's own mitigation is Linux-only and gated on low
//     /tmp space, so it never runs on macOS.
afterAll(async () => {
  if (server.browser === 'chromium') {
    await cdp().send('HeapProfiler.collectGarbage');
  }
});

// 2f. Drafts stay out of the captures. A composer autosaves into the browser's IndexedDB, which
//     outlives a test, and restores that text when it mounts, so a filled composer would show up in a
//     later capture; opening a composer also fetches drafts from the homeserver. Reads find no draft
//     and writes do nothing; the checks that read no storage stay real.
vi.mock('@/controllers/draft/draft', async (importOriginal) => {
  const { DraftController } = await importOriginal<typeof import('@/controllers/draft/draft')>();
  const stub: Partial<typeof DraftController> = {
    getAll: async () => [],
    getAutosaveToRestore: async () => null,
    fetchDrafts: async () => {},
    getOrFetchOverflow: async () => [],
    commitUpdateAutosave: async () => {},
    commitDeleteAutosave: async () => {},
    commitCreate: async () => null,
    commitUpdate: async () => false,
    commitDelete: async () => {},
  };
  return { DraftController: Object.assign(Object.create(DraftController), stub) };
});

// 3. Load Inter Tight from `@fontsource-variable/inter-tight` (committed npm
//    dep; same font as the real app's `next/font/google` Inter Tight, just
//    sourced locally so VRT has no network dependency). Vite resolves the
//    `?url` import to a hashed asset URL the browser can fetch.
//
//    `globals.css` declares `font-family: 'Inter Tight'`, but the fontsource
//    package ships under `'Inter Tight Variable'` — re-declare the @font-face
//    here under the family name the app actually uses so no CSS override is
//    needed. `font-display: block` plus `await document.fonts.ready` in
//    `renderForVRT` guarantee the screenshot is never taken on the fallback
//    face.
import latinWoff2Url from '@fontsource-variable/inter-tight/files/inter-tight-latin-wght-normal.woff2?url';
import latinExtWoff2Url from '@fontsource-variable/inter-tight/files/inter-tight-latin-ext-wght-normal.woff2?url';

const fontFaceCss = `
  @font-face {
    font-family: 'Inter Tight';
    font-style: normal;
    font-display: block;
    font-weight: 100 900;
    src: url(${latinWoff2Url}) format('woff2-variations');
    unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
  }
  @font-face {
    font-family: 'Inter Tight';
    font-style: normal;
    font-display: block;
    font-weight: 100 900;
    src: url(${latinExtWoff2Url}) format('woff2-variations');
    unicode-range: U+0100-024F, U+0259, U+1E00-1EFF, U+2020, U+20A0-20AB, U+20AD-20CF, U+2113, U+2C60-2C7F, U+A720-A7FF;
  }
`;
const fontStyleEl = document.createElement('style');
fontStyleEl.id = '__vrt_inter_tight__';
fontStyleEl.textContent = fontFaceCss;
document.head.appendChild(fontStyleEl);

// Load the faces before any test. `renderForVRT` used to await `document.fonts.ready`
// inside the test, so the first capture in a file paid the cold load against the
// 30s test budget. Playwright's screenshot path waits on the same promise. Doing
// it here keeps that cost out of the test. A hard hang fails the file with this
// message instead of a generic test timeout.
const VRT_FONT_PRELOAD_TIMEOUT_MS = 20_000;
await new Promise<void>((resolve, reject) => {
  const timer = setTimeout(
    () => reject(new Error(`VRT fonts were not ready after ${VRT_FONT_PRELOAD_TIMEOUT_MS}ms`)),
    VRT_FONT_PRELOAD_TIMEOUT_MS,
  );
  void Promise.all([document.fonts.load('16px "Inter Tight"'), document.fonts.load('700 16px "Inter Tight"')])
    .then(() => document.fonts.ready)
    .then(() => {
      clearTimeout(timer);
      resolve();
    })
    .catch((error: unknown) => {
      clearTimeout(timer);
      reject(error);
    });
});
