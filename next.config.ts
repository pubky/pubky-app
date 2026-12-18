import { withSentryConfig } from '@sentry/nextjs/config';
import withSerwistInit from '@serwist/next';
import createNextIntlPlugin from 'next-intl/plugin';
import type { NextConfig } from 'next';
import { z } from 'zod';
import packageJson from './package.json';
import { excludeChunksCarrying } from './src/libs/pwa/precacheExclude';

// The offline bundle: a static export with no app server, served from 127.0.0.1 (docs/offline-bundle.md).
const isStaticExport = process.env.NEXT_PUBLIC_STATIC_EXPORT === 'true';
const PAGE_EXTENSIONS = ['tsx', 'ts', 'jsx', 'js'];

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_APP_VERSION: process.env.NEXT_PUBLIC_APP_VERSION ?? packageJson.version,
  },
  reactCompiler: true,
  // `next dev` otherwise upserts a managed "nextjs-agent-rules" block into AGENTS.md on every run.
  // That file is hand-maintained for every agent (see its Tooling map), so the generator stays off.
  agentRules: false,
  // Source maps are generated for every build (browser + server), but the Sentry plugin upload
  // is disabled below. Docker builds inject Debug IDs and optionally upload maps when Sentry
  // build credentials are provided; public builds without those credentials skip upload.
  // See docs/sentry.md + ADR 0018.
  // The offline bundle ships no maps: nothing uploads them, and they would triple the zip.
  productionBrowserSourceMaps: !isStaticExport,
  experimental: {
    serverSourceMaps: true,
  },
  // Only use standalone output when building for Docker (set NEXT_STANDALONE=true)
  ...(process.env.NEXT_STANDALONE === 'true' && { output: 'standalone' }),
  // Route handlers, metadata images and pages that need a request are named `*.server.ts(x)`, so
  // the static export leaves them out and every other build sees today's routes.
  pageExtensions: isStaticExport ? PAGE_EXTENSIONS : [...PAGE_EXTENSIONS, 'server.tsx', 'server.ts'],
  async rewrites() {
    // Development convenience only. Deployed containers use their reverse proxy so the
    // Shop upstream can change at deploy time without rebuilding the App image.
    if (process.env.NODE_ENV !== 'development' || !process.env.SHOP_EMBED_PROXY_ORIGIN) return [];
    const origin = z
      .url()
      .refine((value) => {
        const url = new URL(value);
        return (
          ['http:', 'https:'].includes(url.protocol) &&
          !url.username &&
          !url.password &&
          url.pathname === '/' &&
          !url.search &&
          !url.hash
        );
      })
      .parse(process.env.SHOP_EMBED_PROXY_ORIGIN);
    return [{ source: '/shop-embed/:path*', destination: `${new URL(origin).origin}/shop-embed/:path*` }];
  },
  async redirects() {
    return [
      // /profile/[pubky] is the canonical other-user posts view (see app/profile/[pubky]/page.tsx).
      // The legacy /profile/[pubky]/posts route is kept as a 308 permanent redirect so existing
      // bookmarks, shares, and search indexes consolidate onto the canonical URL without invoking
      // any React/SSR work for the legacy path.
      {
        source: '/profile/:pubky/posts',
        destination: '/profile/:pubky',
        permanent: true,
      },
      // The Terms of Service give the Privacy Policy's address as https://pubky.app/privacy.
      {
        source: '/privacy',
        destination: '/privacy-policy',
        permanent: true,
      },
    ];
  },
  // A static export has no server to rewrite or redirect; the offline bundle's launcher serves the
  // two redirects itself.
  ...(isStaticExport && {
    output: 'export',
    images: { unoptimized: true },
    rewrites: undefined,
    redirects: undefined,
  }),
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals.push('@synonymdev/pubky');
    }

    return config;
  },
  // Turbopack config for WebAssembly dependencies
  turbopack: {
    resolveAlias: {
      '@synonymdev/pubky': '@synonymdev/pubky/index.js',
    },
  },
};

const withSerwist = withSerwistInit({
  swSrc: 'src/sw.ts',
  swDest: 'public/sw.js',
  // Build-tool flag (like NEXT_STANDALONE), webpack dev only: `SERWIST_DEV=true npm run dev:https`.
  // Dev builds ship an empty precache, so the offline fallback needs `npm run build && npm run start`.
  disable: process.env.NODE_ENV === 'development' && process.env.SERWIST_DEV !== 'true',
  // Serwist's injected entry calls `window.serwist.register()` without a `.catch()`, so a rejected
  // `navigator.serviceWorker.register()` reaches Sentry as an unhandled error even though it is an
  // expected browser/network condition. Registration is done by ServiceWorkerRegistrationProvider,
  // which handles that rejection, after useServiceWorkerUpdate has attached its lifecycle listeners;
  // the injected entry still exposes `window.serwist` with the same script URL and scope (docs/pwa.md).
  register: false,
  // The local-first UI recovers on its own; a forced reload would drop in-progress state.
  reloadOnOnline: false,
  // `public/` precache allow-list. Public entries bypass `exclude` and
  // `maximumFileSizeToCacheInBytes` (appended last by @serwist/build), so this list is the
  // only size control for public assets. Keep it additive: only what the shell, the manifest
  // and the offline page need. Illustrations, landing media and screenshots stay out.
  globPublicPatterns: [
    'offline.html',
    'manifest.json',
    'pubky-logo.svg',
    'pubky-favicon.svg',
    'images/manifest/web-app-manifest-{48x48,72x72,96x96,128x128,144x144,152x152,180x180,192x192,384x384,512x512,512x512-maskable}.png',
  ],
  // The largest chunk is ~1.75 MB; an over-limit chunk is dropped with only a build warning
  // and would break offline boot, so keep headroom above the 2 MiB default.
  maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
  // Webpack-asset exclusions. Setting this replaces Serwist's default list, so its two entries
  // (source maps are ~30 MB) stay first. The social v1 migrator (~800 KB, wasm inlined as base64)
  // is loaded once per account by the migration gate and never again, so its chunk is left to the
  // network. It is matched by the module it carries, not by file name: Next names a chunk holding
  // a >160 KB node_modules module by a hash of the module path (docs/pwa.md, "Precache diet").
  exclude: [/\.map$/, /^manifest.*\.js$/, excludeChunksCarrying('pubky-social-migrator')],
});

const composedConfig = withSerwist(createNextIntlPlugin()(nextConfig));

export default withSentryConfig(composedConfig, {
  silent: !process.env.CI,
  // SDK v11: `disableLogger` moved to webpack.treeshake.removeDebugLogging.
  webpack: {
    treeshake: {
      removeDebugLogging: true,
    },
  },
  // Disable the Sentry plugin upload. Docker builds handle Debug-ID injection and optional
  // source-map upload via sentry-cli, while public builds without Sentry credentials skip upload.
  sourcemaps: {
    disable: true,
  },
  // Release identification comes from Sentry.init({ release }) at runtime. Local builds use the
  // package version; Docker CI overrides NEXT_PUBLIC_APP_VERSION with the commit SHA so events
  // and uploaded maps share one release value. Disable release creation here so the plugin never
  // attempts Sentry API calls.
  release: {
    create: false,
  },
  // tunnelRoute deferred — adopting it requires creating middleware.ts to exclude
  // the /monitoring path. Revisit if Sentry shows ad-blocker drops.
});
