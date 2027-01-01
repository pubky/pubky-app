import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';
import { playwright } from '@vitest/browser-playwright';
import { VRT_VIEWPORT_DESKTOP } from './src/test-utils/vrt.viewports';

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  resolve: {
    // Force a single copy of these packages so we never load two versions at once.
    dedupe: ['react', 'react-dom'],
  },
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      reportOnFailure: true,
    },
    onConsoleLog(log) {
      if (log.includes('Not implemented: navigation')) {
        return false;
      }
      return true;
    },
    // Vitest 5 defaults to `.vitest/attachments`; vrt.yml uploads failure
    // screenshots from this path and `.gitignore` excludes it.
    attachmentsDir: '.vitest-attachments',
    dangerouslyIgnoreUnhandledErrors: false,
    silent: false,
    projects: [
      // Unit tests run in jsdom.
      {
        plugins: [react(), tsconfigPaths()],
        test: {
          name: 'unit',
          environment: 'jsdom',
          setupFiles: ['./src/config/test.ts'],
          globals: true,
          include: ['**/*.test.{ts,tsx}'],
          // .claude excludes local tooling worktrees checked out inside the repo.
          exclude: ['**/node_modules/**', '**/.claude/**', '**/*.vrt.test.{ts,tsx}'],
          server: { deps: { inline: ['react-tweet'] } },
        },
      },
      // VRT(Visual Regression Tests) run in real browsers via Playwright.
      {
        plugins: [react(), tsconfigPaths()],
        optimizeDeps: {
          include: [
            'react',
            'react-dom',
            'react-dom/client',
            'react/jsx-runtime',
            'react/jsx-dev-runtime',
            'next/font/google',
          ],
          // `lucide-react/dynamic` dynamically imports every icon; when Vite
          // pre-bundles it alongside `lucide-react`, Rolldown splits all ~1,900
          // icons into separate chunks and `deps/lucide-react.js` statically
          // imports every one of them (~1,900 HTTP requests per test file).
          exclude: ['lucide-react/dynamic', 'lucide-react/dynamic.js', 'lucide-react/dynamicIconImports'],
        },
        test: {
          name: 'vrt',
          globals: true,
          testTimeout: 30_000,
          // Vitest's default 1s poll budget is tight for debounced observers
          // (e.g. useInfiniteScroll) and async renders on busy macOS WebKit runners.
          expect: {
            poll: {
              timeout: 5_000,
            },
          },
          // Vitest's Playwright webkit provider can throw
          // `route.fulfill: Target page, context or browser has been closed` when
          // multiple test files run in parallel within a browser context. Running
          // test files sequentially per browser avoids the race while still letting
          // chromium, firefox, and webkit run concurrently.
          fileParallelism: false,
          include: ['**/*.vrt.test.{ts,tsx}'],
          exclude: ['**/node_modules/**', '**/.claude/**'],
          setupFiles: ['./src/test-utils/vrt.setup.ts'],
          server: { deps: { inline: ['react-tweet'] } },
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            // Shared by comparison (`npm run test:vrt`) and regeneration
            // (`--update`). A capture within this ratio of the committed
            // baseline is treated as unchanged, so `--update` only rewrites
            // baselines that changed beyond sub-pixel/anti-aliasing noise.
            // Trade-off: visual diffs under this ratio won't be flagged.
            //
            // `threshold` is the per-pixel colour tolerance: a pixel counts
            // as mismatched only when its YIQ delta exceeds
            // `35215 * threshold²`. Anti-aliased pixels are never counted
            // (`includeAA` stays false). The default 0.1 (allowance ~352)
            // let a page background change from #eeeef6 to #ffffff (delta
            // ~134) pass on 98% of the page; 0.05 (allowance ~88) flags it
            // and still ignores a uniform grey shift of up to ~13 levels.
            // Trade-off: an even fainter whole-surface change is not flagged.
            expect: {
              toMatchScreenshot: {
                comparatorName: 'pixelmatch',
                comparatorOptions: {
                  allowedMismatchedPixelRatio: 0.001,
                  threshold: 0.05,
                },
                // Image-heavy suites (Home, Collections) on WebKit need extra
                // headroom for layout to settle after fonts/images decode.
                timeout: 15_000,
              },
            },
            // `viewport` below is the INITIAL browser size only. Each test
            // resizes the page per-call via `page.viewport(w, h)` inside
            // `renderForVRT` (see `src/test-utils/vrt.tsx`), so mobile
            // (VRT_VIEWPORT_MOBILE) is driven by the test, not by this
            // config. Add new sizes to `src/test-utils/vrt.viewports.ts`.
            instances: [
              {
                browser: 'chromium',
                viewport: VRT_VIEWPORT_DESKTOP,
              },
              {
                browser: 'firefox',
                viewport: VRT_VIEWPORT_DESKTOP,
              },
              // `webkit` covers Safari's rendering engine. Nobody browses with
              // WebKit on Linux, so it runs on macOS only and there are no
              // `*-webkit-linux.png` baselines; skipping it here keeps a local
              // Linux run from creating them.
              ...(process.platform === 'linux'
                ? []
                : [
                    {
                      browser: 'webkit' as const,
                      viewport: VRT_VIEWPORT_DESKTOP,
                    },
                  ]),
            ],
          },
        },
      },
    ],
  },
});
