# Environment Variables

Configuration is split into two surfaces with different lifetimes:

- **Build-time (`src/libs/env/env.ts`)**: build-intrinsic public values and server-only variables, validated with Zod at module load.
- **Runtime (`src/libs/runtime-config/`)**: everything environment-specific or deployer-facing, read from `PUBKY_RUNTIME_*` env vars at request time so a single Docker image works everywhere.

## Build-time environment (`Env`)

All build-time variables are validated in `src/libs/env/env.ts` using Zod schemas. This provides:

- **Type safety**: All env vars are properly typed
- **Validation**: Invalid values cause startup errors
- **Defaults**: Sensible defaults where applicable
- **Documentation**: Clear indication of what each variable does

The schema is intentionally small:

- **Build-intrinsic public values** (baked into the artifact by design): `NEXT_PUBLIC_DB_NAME`, `NEXT_PUBLIC_DB_VERSION` (default `4` since the social v1 port, 2026-10-30; the Docker workflows pass the same value as a build arg, so a bump is the app change plus a CI-task PR, and a mismatch recreates the local database: ADR-0019, `docs/data-patterns.md`, _Schema changes_), `NEXT_PUBLIC_DEBUG_MODE`, `NEXT_PUBLIC_APP_VERSION`, `NEXT_PUBLIC_STATIC_EXPORT` (`true` builds the static export, the offline bundle, which has no app server and bakes the runtime config at build time with a strict parse: `docs/offline-bundle.md`, ADR-0032).
- **Server-only variables** (never exposed to the browser): `HOMESERVER_ADMIN_URL` / `HOMESERVER_ADMIN_PASSWORD` (dev/test signup tokens) and the Chatwoot support credentials (`BASE_URL_SUPPORT`, `SUPPORT_API_ACCESS_TOKEN`, `SUPPORT_ACCOUNT_ID`).
- `NODE_ENV` / `VITEST`.

### Adding or Modifying Variables

First decide which surface the value belongs to:

- **Environment-specific or deployer-facing (public)** → it is runtime config. Add it to `src/libs/runtime-config/runtime-config.schema.ts` (schema + default + `PUBKY_RUNTIME_*` name) and expose a lazy getter from `src/libs/runtime-config/runtime-config.ts`. Do NOT add a `NEXT_PUBLIC_*` name for it.
- **Build-intrinsic or server-only** → it belongs in `env.ts`. You MUST update **two places**:

#### 1. Add to `envSchema`

```typescript
const envSchema = z.object({
  // ... existing variables ...
  MY_SERVER_ONLY_VAR: z.string().min(1).optional(),
});
```

#### 2. Add to `parseEnv()`

```typescript
function parseEnv(): z.infer<typeof envSchema> {
  const result = envSchema.safeParse({
    // ... existing variables ...
    MY_SERVER_ONLY_VAR: process.env.MY_SERVER_ONLY_VAR,
  });
}
```

#### Checklist

- [ ] Added to `envSchema` with Zod validation
- [ ] Added to `parseEnv()` safeParse object
- [ ] Added to `.env.example` with documentation
- [ ] Added to `.env` (local development)
- [ ] Added tests if the variable has special parsing logic

### Usage

Import the validated environment instead of using `process.env` directly:

```typescript
import { Env } from '@/libs/env/env';

const dbVersion = Env.NEXT_PUBLIC_DB_VERSION; // number
const debugMode = Env.NEXT_PUBLIC_DEBUG_MODE; // boolean
```

ESLint allows a literal `process.env.X` read of the five build-intrinsic values (`DB_NAME`, `DB_VERSION`, `DEBUG_MODE`, `APP_VERSION`, `STATIC_EXPORT`) in any file and blocks every other direct read. By convention only two files use that allowance, where importing `Env` is unsuitable: `src/sw.ts` (the service worker is a child compilation of the client bundle, `Env` would pull zod and the error factories into `public/sw.js`, and webpack's DefinePlugin inlines the literal there) and `src/libs/logger/logger.ts`.

## Runtime configuration (`PUBKY_RUNTIME_*`)

All **environment-specific and deployer-facing public values** are configured at **runtime**, not build time, so a single Docker image can be promoted across staging / prod / testnet — and deployed by third parties against their own infrastructure — without rebuilding. See [ADR 0017](adr/0017-runtime-config-injection.md) and [ADR 0018](adr/0018-runtime-sentry-and-decoupled-source-maps.md).

The contract has these tiers:

- **Required (9 network values)**: `nexusUrl` and `cdnUrl` (both only while `indexerSources` includes `nexus`), `homeserver`, `homeserverUrl`, `homegateUrl`, `defaultHttpRelay`, `pkarrRelays`, `testnet`, `deployEnv`. (`defaultHttpRelay` — `PUBKY_RUNTIME_DEFAULT_HTTP_RELAY` — must use `https://`; `http://` is permitted only for localhost in non-production environments.) (`deployEnv` — `PUBKY_RUNTIME_ENV`, `"production"` or `"staging"` — is the deploy's declared identity; it drives the staging homeserver sign-in guard (`isStagingHomeserverDeploy` in `@/config/network`) and the Bitkit Android package the sign-in buttons open (`to.bitkit.dev`, the regtest build, on staging; `to.bitkit` in production; `@/libs/deeplink/deeplink`). It is declared explicitly instead of inferred from network values so config drift can never silently disable the guard.) (`cdnUrl` names Nexus's `/static` base, for 0.x files and avatars; v1 files live beside it at `/v1/static`, derived from this value with no env var of its own: `getV1CdnUrl` in `@/config/nexus`.) (`homeserverUrl` is the homeserver's HTTP base URL, used for invite-code verification — the homeserver pubkey has no resolvable HTTPS endpoint, see [pubky-homeserver#410](https://github.com/pubky/pubky-homeserver/issues/410).)
- **Optional indexer sources**: `indexerSources` (`PUBKY_RUNTIME_INDEXER_SOURCES`) names where Nexus reads are answered, in the order they are asked: `nexus` (the default, Nexus alone), `local` (the index this browser builds from homeservers for the signed-in account) or `local,nexus` (the local index first, Nexus for what it cannot answer). Without `nexus`, `PUBKY_RUNTIME_NEXUS_URL` and `PUBKY_RUNTIME_CDN_URL` may be left unset: avatars and attachments are then same-origin `/_pubky/` paths the service worker fills from the owner's homeserver (`docs/pwa.md`, _Local media_), so a deploy without Nexus needs a production build with the worker registered. Any other list fails startup.
- **Optional third-party embeds**: `thirdPartyEmbeds` (`PUBKY_RUNTIME_THIRD_PARTY_EMBEDS`, `"true"`/`"false"`, default on) lets a post's first link render as a YouTube, Vimeo or X embed or a link preview, which the browser loads from that site. Off, the link stays plain text in the post; links to posts in the app still embed. The offline bundle turns it off so a page contacts only homeservers and relays (`docs/offline-bundle.md`).
- **Optional local index window**: `indexerWindowMs` (`PUBKY_RUNTIME_INDEXER_WINDOW_MS`, a positive integer in milliseconds) is how far back the local index loads each author's recent activity on a sync; older posts load as a feed scrolls past them (ADR-0031). Unset keeps the index's own default of 30 days. The local-index e2e run sets a window of minutes, so a spec can seed posts outside it without backdating them.
- **Optional older social tree**: `indexerLegacyTree` (`PUBKY_RUNTIME_INDEXER_LEGACY_TREE`, `true` or `false`, unset is `false`) makes the local index also read the tree accounts wrote before social v1, for the authors who have not migrated yet, so a deploy without Nexus shows them with their profiles, follows, posts, tags and media. An author with a social v1 profile is read from v1 alone. The app still writes v1 only. Meaningful only with `local` among `PUBKY_RUNTIME_INDEXER_SOURCES`; changing it makes each browser read its scope again from the start (ADR-0031).
- **Optional saved copy without content**: `indexerSavedContent` (`PUBKY_RUNTIME_INDEXER_SAVED_CONTENT`, `true` or `false`, unset is `true`) decides whether the saved copy of the local index in the user's `/priv` keeps posts' and profiles' data. `false` saves pointers, hashes and tags' labels alone, within an 8 MB budget instead of 200 MB, so the copy fits a 20 MB homeserver quota and holds no one's content; a device that starts from it fetches posts and profiles from their authors' homeservers. Same format, so devices on either setting share the folder. Unset, it is `true`, or `false` when `nookUrl` is set, since a Nook saves pointers alone. Meaningful only with `local` among `PUBKY_RUNTIME_INDEXER_SOURCES`.
- **Optional Nook**: `nookUrl` (`PUBKY_RUNTIME_NOOK_URL`, a URL) is a Nook (pubky-nexus `nexus-nook`) a signed-in user can enroll in from Settings > Network. The page asks the Nook to start an enrollment (`POST <nookUrl>/enroll`) and shows the `pubkyauth://` link it answers as a QR code and a link for Pubky Ring. Once approved, the Nook keeps the user's saved copy up to date, and the section reads "Nook on" when the copy's `hot` was folded by, or records folded, a writer whose id starts with `nook-`. Unset, no Nook is offered. Meaningful only with `local` among `PUBKY_RUNTIME_INDEXER_SOURCES`.
- **Embedded Shop**: Shop navigation always opens `/shop`, which embeds the separately deployed Shop at `/shop-embed`. There is no enable flag or external fallback. See [Embedded Shop](#embedded-shop) for deployment requirements.
- **Optional (5 Sentry values)**: `sentryDsn` (absent/empty disables Sentry entirely), `sentryEnvironment` (absent falls back to `NODE_ENV`), `sentryTracesSampleRate` / `sentryReplaysSessionSampleRate` / `sentryReplaysOnErrorSampleRate` (defaults `0.1` / `0.0` / `1.0`). A malformed value (bad DSN URL, rate outside `[0,1]`) fails loudly.
- **Optional (2 Pulse values)**: `pulseClientKey` (absent/empty disables Pulse entirely; a provided value must start with `pulse_client_`) and `pulseEndpoint` (absent uses the SDK's hosted ingest host). See the Pulse paragraph below.
- **Optional moderation identity**: `moderationId` must be a raw 52-character z-base-32 Pubky when set. In deployed environments, leaving it unset disables moderation-tag matching and the one-time default follow.
- **Optional/defaulted public values**: operational polling and TTL settings, moderated tags, exchange-rate API, Prelude, Plausible, metadata/branding defaults, and external links. Missing values use the defaults in `src/libs/runtime-config/runtime-config.schema.ts`; malformed provided values still fail loudly.
- **Optional paid-unlock regions**: `regionModes` (`PUBKY_RUNTIME_REGION_MODES`) lists the regions where paid unlocks are held, in the grammar the Shop reads from the same-named variable and the transaction service from `REGION_MODES` (`EU=blocked,GB=blocked,US=blocked` at launch; selectors are an ISO country code, `EU` or `UNKNOWN`, modes `open`, `nuanced`, `blocked`; `none` opens everything). Unset means no region check and no request. A malformed list fails startup. When set, `usePaidUnlockAvailability` reads the viewer's country once per page load from the Shop's `/shop-embed/api/marketplace/client-region` route (same origin, see [Shop inside Pubky App](shop-embedding.md)) and holds Unlock and the composer's lock switch in a listed region, so the viewer hears it before the payment step. A viewer whose country the edge cannot tell is held like the Shop holds them (`UNKNOWN` defaults to the strictest listed mode; set `UNKNOWN=open` to let them through). A Shop route that cannot answer (no Shop mounted, an outage) never blocks anyone: the check is advisory and the Lock Server's HTTP 451 still lands on its own state in the pay dialog. Keep the value equal to the Shop's and the Lock Server's list, and change all three together.
- **Optional Pubky Passport origin**: `passportUrl` (`PUBKY_RUNTIME_PASSPORT_URL`) is the Passport signer used by every "Continue with Google" entry point (landing hero, `/sign-in`, `/onboarding/join`). In deployed mode it has **no default**: unset disables the feature, so production stays off until a real Google sign-up and sign-in have been verified against the intended Passport + Homegate deployment. Local dev defaults to `https://passport.staging.pubky.app`; an explicit blank value disables it. Passport only accepts HTTPS callbacks, so the buttons are shown only when the page itself is served over HTTPS (`isPassportConfigured()` in `@/config/network` is the pure server-safe check; `usePassportEligibility` resolves the browser-side HTTPS check after mount). Plain `npm run dev` (HTTP) hides the buttons, redirects `/onboarding/join` to `/onboarding/human`, and logs a one-time warning; use `npm run dev:https` to exercise Passport locally. Passport's fallback callback is the static `public/passport/return.html` (path in `src/config/passport.ts`), not a Next route: a route under the root layout would boot the session restore inside the popup (same rule as the offline page, see `docs/pwa.md`).

- **Optional Apple on the Passport button**: `passportApple` (`PUBKY_RUNTIME_PASSPORT_APPLE`, `"true"`/`"false"`) enables the provider layout at every entry point (landing hero, `/sign-in`, `/onboarding/join`, guest banner): "Continue with" followed by Google and Apple marks, with the accessible name "Continue with Google or Apple". Below `sm` the guest banner shows only the marks. Help includes Apple/iCloud and failed-attempt toasts say "Passport". With the flag off, the button says "Continue with Google", help describes Google Drive, and failure copy remains Google-specific. The app opens the same Passport authorization flow in both states; the person chooses the provider in Passport. Off by default in every mode; enable only after the target Passport deployment's Apple setup and legal copy are cleared. It has no effect without `passportUrl` (`isPassportAppleEnabled()` in `@/config/network`).

Pulse browser telemetry is opt-in: set the public, write-only `PUBKY_RUNTIME_PULSE_CLIENT_KEY`
(`pulse_client_…`, never an admin key); omit it for zero Pulse tracking. `PUBKY_RUNTIME_PULSE_ENDPOINT`
optionally overrides the SDK's hosted ingest host (`https://ingest.pubkypulse.com`); that fallback is silent,
so a deployer running their own Pulse must set it or their users' events go to Pubky's host.
Pulse collects anonymous sessions, route templates, the
browser and operating-system versions the SDK parses from the user agent, and errors scrubbed by the same
redaction/drop policy as Sentry; never the browser language (`deviceInfo.language` is off), bodies, replay, raw error context, request timings or identified users. Network failures arrive as application errors through that same
policy — the SDK's fetch-level network tracking is off, because its events bypass the drop rules.

With a client key configured, an analytics banner asks each browser for consent before Pulse
initializes or stores an identifier. Accept/decline is stored separately as `pubky-pulse-consent-v1`,
and accepting also stores the acceptance time as `pubky-pulse-consent-v1-granted-at`, which each tab
mirrors in a `sessionStorage` marker naming the consent its own Pulse state started under. Neither is
an identifier and neither is sent; they only let a tab that was suspended or away during a withdrawal
notice it on its next run and clean up then. A withdrawal deletes the browser-wide state, so accepting
again starts a new anonymous browser in every tab; the stale tab deletes its own client and session
alone, because the anonymous ID and queued events it finds now belong to the current consent and other
tabs are still using them. One limit sits in the SDK: it cannot tell whose events are in the shared
queue, and replayed events are not filtered again. So an event a suspended tab re-queues after another
tab's withdrawal already ran (a failed retry, or an unload) can still be sent by whichever tab flushes
next. Users can withdraw in **Settings → Privacy and Safety** or the **Pulse analytics** button (also
available to guests). Withdrawal stops collection without flushing and deletes the anonymous ID,
session and any queued events from this browser; it does not delete data the server already received.
Without a key — or on a testnet deploy (`PUBKY_RUNTIME_TESTNET=true`), which disables Pulse exactly as it
disables Sentry — neither the banner nor analytics controls appear, and nothing is collected.
Only consented visits are measured, so analytics are a partial, self-selected view of usage.
This consent covers Pulse only, which is why the banner scopes its promise to Pubky Pulse rather than to
analytics in general: the optional Plausible script (`PUBKY_RUNTIME_PLAUSIBLE_DOMAIN` /
`PUBKY_RUNTIME_PLAUSIBLE_SCRIPT_URL`) is cookieless, stores no identifier, and is configured and served
independently of it.

### Why a separate mechanism

Next.js inlines every literal `process.env.NEXT_PUBLIC_*` reference at **build time** (even in server code). A value baked into the image cannot change per environment. To make these values runtime-configurable we read **non-`NEXT_PUBLIC_` env names** (`PUBKY_RUNTIME_*`) on the server at request time and inject them into the HTML.

### How it works

- The server reads `PUBKY_RUNTIME_*` at boot (fail-fast in `src/instrumentation.ts`) and at request time, validates them, and memoizes the result (`src/libs/runtime-config/runtime-config.ts`).
- The validated config is serialized into a **raw inline `<script>`** (`window.__PUBKY_CONFIG__`) rendered first in `<body>` by `ContainerRoot`, so it executes during HTML parsing — before any app bundle (including `instrumentation-client.ts`) evaluates. It must stay a raw `<script>` element: App Router's `next/script` defers inline `beforeInteractive` content until after the main bundle's module scope runs.
- App code reads values through lazy getters from `@/libs/runtime-config/runtime-config`, usually re-exported through concrete config modules such as `@/config/nexus`, `@/config/network`, `@/config/sync`, `@/config/moderation`, `@/config/metadata`, and `@/config/externalLinks`.
- Schema, tiers, and defaults live in `src/libs/runtime-config/runtime-config.schema.ts`.

```typescript
import { getNexusUrl } from '@/config/nexus';
import { getHomeserver, getTestnet } from '@/config/network';

const url = getNexusUrl(); // resolved at call time
```

> Do NOT read `process.env.PUBKY_RUNTIME_*` directly, and do NOT invent new `NEXT_PUBLIC_*` names for runtime-configurable values — ESLint rules block both. Use the getters.

### Strict (deployed) vs lenient (dev/test)

- **Deployed (`NODE_ENV=production`, including staging), or `PUBKY_RUNTIME_CONFIG_REQUIRED=true`**: all nine network values must be set. Missing/invalid config throws **at boot** (no silent fallback to staging defaults).
- **Local dev / tests**: the SAME `PUBKY_RUNTIME_*` names are read leniently — unset values resolve to the staging defaults in `runtime-config.schema.ts` (including `deployEnv: staging`, so the staging sign-in guard is active in plain local dev; set `PUBKY_RUNTIME_ENV=production` in `.env.local` to turn it off), including the staging moderation identity. Partial overrides (e.g. only `PUBKY_RUNTIME_NEXUS_URL=http://localhost:8080` in `.env.local`) layer over those defaults.
- **Optional/defaulted tiers**: `PUBKY_RUNTIME_SENTRY_*` and the other deployer-facing public values can be set independently in any mode; malformed provided values fail loudly.

`PUBKY_RUNTIME_MODERATION_ID` is intentionally different from the other app defaults in deployed mode: unset resolves to `undefined`, while a configured value must be a valid Pubky. This prevents a missing production setting from silently targeting the staging moderation account. Deployed startup emits a warning when it is unset so operators can distinguish an intentional disabled state from missing configuration.

> Running a production build locally (`npm run build && npm run start`) runs as `NODE_ENV=production`, so it **requires** all nine network `PUBKY_RUNTIME_*` values. `npm run dev` does not — unset values use staging defaults. See the `PUBKY_RUNTIME_*` block in `.env.example`.

### These are PUBLIC values

`PUBKY_RUNTIME_*` are public (URLs, the homeserver public key, relay lists, the Sentry DSN, the write-only Pulse client key) — they are exposed to the browser by design. They are **not secrets**; deployment tooling should not treat them as sensitive.

### Running the public image (`docker run`)

Starting point for any deployer — nine required values plus the optional Sentry and Pulse tiers. Replace the example hosts and angle-bracket placeholders with your deployment's values:

```bash
docker run -p 3000:3000 \
  -e PUBKY_RUNTIME_NEXUS_URL=https://nexus.example.com \
  -e PUBKY_RUNTIME_CDN_URL=https://nexus.example.com/static \
  -e PUBKY_RUNTIME_HOMESERVER='<homeserver-pubkey>' \
  -e PUBKY_RUNTIME_HOMESERVER_URL=https://homeserver.example.com \
  -e PUBKY_RUNTIME_HOMEGATE_URL=https://homegate.example.com \
  -e PUBKY_RUNTIME_DEFAULT_HTTP_RELAY=https://httprelay.example.com/inbox \
  -e PUBKY_RUNTIME_PKARR_RELAYS='["https://pkarr.example.com"]' \
  -e PUBKY_RUNTIME_TESTNET=false \
  -e PUBKY_RUNTIME_ENV=production \
  -e PUBKY_RUNTIME_SENTRY_DSN='https://<key>@<org>.ingest.sentry.io/<project>' \
  -e PUBKY_RUNTIME_SENTRY_ENVIRONMENT=production \
  -e PUBKY_RUNTIME_PULSE_CLIENT_KEY='pulse_client_<your-client-key>' \
  -e PUBKY_RUNTIME_PULSE_ENDPOINT=https://ingest.example.com \
  pubky-app
```

Omit the `PUBKY_RUNTIME_SENTRY_*` lines to run without Sentry, and the `PUBKY_RUNTIME_PULSE_*` lines to run without Pulse (no consent banner, no analytics controls). Set both Pulse values together: a client key with no endpoint sends to Pubky's hosted ingest host. Other public runtime values are optional/defaulted; set them only when you need to tune polling/TTL behavior, branding/metadata, analytics, moderation, Prelude, exchange rates, or external links. Note for Sentry users: the image ships without browser source maps (Debug IDs only) — see the source-maps section of [docs/sentry.md](sentry.md).

### Profile indexing protection

`PUBKY_RUNTIME_PROFILE_LOCAL_EDIT_TTL_MS` is an optional positive integer in milliseconds
(default `300000`). It protects a locally saved profile while Nexus catches up. Five minutes
matches the existing tag-mutation grace period; it is not a measured indexing SLA. The window
is independent of `PUBKY_RUNTIME_TTL_USER_MS`, so a deployer can extend it without changing the
normal refresh frequency. Rejected refreshes during that window use `PUBKY_RUNTIME_TTL_RETRY_DELAY_MS`.
A longer window also delays accepting conflicting edits from another device. Matching, newer
Nexus data requested after the local edit can confirm it early; expiry alone does not prove indexing.

### Homeserver capabilities (fixed policy)

The scopes a grant is asked for are product policy in [`src/config/auth.ts`](../src/config/auth.ts), not environment variables: `APP_CAPABILITIES` (`/pub/pubky.app/:rw`, the 0.x tree, kept so a delete still reaches a migrated object's 0.x copy and the migrator can list the tree), `SOCIAL_V1_APP_CAPABILITIES` (`/pub/social/v1/:rw`, `/priv/social/v1/:rw`, `/priv/app.pubky/v1/:rw`, explicit and not inherited from the Locks `/priv/social/:rw` entry) and `LOCKS_CAPABILITIES`; `HOMESERVER_CAPABILITIES` in `@/config/network` is their concatenation. `hasSocialV1Capabilities` (`@/libs/capabilities/capabilities`) checks a session against the data model package's `MIGRATION_CAPS` (`pubky-social-specs`), which spells the same four scopes, and the migration gate signs out a session that lacks one (ADR-0026). Only `PUBKY_RUNTIME_AUTH_CLIENT_ID` (below) is deploy-specific.

### Nexus API version (fixed policy)

Which Nexus API the app speaks is not configurable: `NEXUS_API_VERSION = 'v1'` in [`src/config/nexus.ts`](../src/config/nexus.ts) prefixes every call `buildNexusUrl` makes, and the one call that stays on the frozen `/v0` (`filesApi.getFiles`, the file details of 0.x attachments) names its version where it is made (ADR-0027, _Nexus API version_). The same module fixes `NEXUS_V1_STATIC_PATH` (`/v1/static`, the route v1 media is served under, derived from `PUBKY_RUNTIME_CDN_URL` by `getV1CdnUrl` with no env var of its own) and `NEXUS_FILES_BY_IDS_MAX_URIS` (100, the OpenAPI cap on one `files/by_ids` request). Deploy coupling follows from this: the app ships with, never before, the Nexus that serves `/v1`, and the proxy in front of Nexus has to forward `/v1/*`.

### Social v1 migration (fixed policy)

[`src/config/social-migration.ts`](../src/config/social-migration.ts) fixes what the migration gate reads before it runs the engine: `SOCIAL_MIGRATION_TRANSFORM_REV` (the mirror of the migrator's `transformRev`, contract-tested; a flag recorded under a lower revision is walked again), `SOCIAL_MIGRATION_FLAG_PATH` (`/priv/social/v1/_migrated.json`), `SOCIAL_MIGRATION_AUTO_RETRY_DELAYS_MS` (2 s, 5 s, 15 s) and `SOCIAL_MIGRATION_PROGRESS_THROTTLE_MS` (200 ms). None is an environment variable.

### Homeserver mute list sync

Cross-session mute alignment polls the private mute directory on the homeserver. The poll interval and the debounce are fixed in [`src/config/mute-sync.ts`](../src/config/mute-sync.ts) (`MUTE_SYNC_POLL_INTERVAL_MS`, 30 s; `MUTE_SYNC_DEBOUNCE_MS`), not environment variables. The page-visibility pause follows `PUBKY_RUNTIME_NOTIFICATION_RESPECT_PAGE_VISIBILITY`. It polls rather than following a session-bound event stream because such a stream's session lease is unbounded while its response headers are outstanding (ADR-0014, pubky/pubky-homeserver#798).

### Homeserver sync read bound (fixed policy)

The wait for one homeserver read held under a sync lock (under a per-user lock, the whole paginated LIST of the mute, bookmark and feed fetches, a bookmark GET batch, a feed GET, the feed write's fenced re-read of the stored copy; under a post's write lock, the post edit's head read and the post delete's listings) is bounded by `HOMESERVER_SYNC_READ_TIMEOUT_MS` in [`src/config/network.ts`](../src/config/network.ts) (30 s), not an environment variable; the PUTs and DELETEs held under those locks are not bounded (ADR-0028, `docs/local-first.md`). The same bound covers the migration gate's flag read on a restore, which holds no lock but holds the restore (ADR-0026), and the notification `last_read` GET (`NotificationApplication.fetchLastReadFromHomeserver`), which holds the poll's in-flight slot and the pre-read of a mark-all-as-read (ADR-0029).

Where the app keeps its own files on the homeserver (`/priv/app.pubky/v1/settings.json`, `last_read.json`, the Locks reader files under `locks/`, and the 0.x `settings.json` and Locks paths it still reads as a fallback) is product policy in [`src/config/app-files.ts`](../src/config/app-files.ts), not an environment variable: every deployment of one version writes the same paths, and a deployment-specific namespace would split one account's settings across versions (`docs/data-patterns.md`, _Homeserver Trees and App Files_).

The shared homeserver event stream (`HomeserverEventStreamCoordinator`) has its reconnect backoff, healthy-after time and alert threshold fixed in [`src/config/homeserver-event-stream.ts`](../src/config/homeserver-event-stream.ts), and the notification `last_read` sync its debounce and poll interval in [`src/config/notification-last-read-sync.ts`](../src/config/notification-last-read-sync.ts) (`NOTIFICATION_LAST_READ_SYNC_DEBOUNCE_MS`, `NOTIFICATION_LAST_READ_SYNC_POLL_INTERVAL_MS`, the mute list's `MUTE_SYNC_POLL_INTERVAL_MS`), not environment variables. On the social v1 tree no channel registers: the private `last_read` file is polled by `NotificationLastReadPollCoordinator` on that interval (ADR-0029), with the same page-visibility pause as the mute list.

## Setting Variables

1. **Development**: Create a `.env.local` file in the project root (both `Env` and `PUBKY_RUNTIME_*` values are honored)
2. **Production**: Set environment variables in your deployment platform
3. **Testing**: Variables are set in `src/config/test.ts`

## Validation Errors

If build-time environment validation fails, you'll see detailed error messages:

```
❌ Environment validation failed:
  - NEXT_PUBLIC_DB_VERSION: Expected number, received string
```

If deployed runtime config is missing or invalid, the server exits at boot with the full list of required `PUBKY_RUNTIME_*` variables.

### Grant authentication identity

`PUBKY_RUNTIME_AUTH_CLIENT_ID` overrides the stable application identity shown to signers.
It defaults to `pubky.app` for `PUBKY_RUNTIME_ENV=production` and `staging.pubky.app` for staging.
Preview hostnames do not change this identity. The runtime schema injects the same value into the browser.
Changing it requires new authorization for saved grants issued with the previous identity. Cookie users obtain a grant
by signing in again. This public client ID identifies the app; requests prove possession of the grant's proof key.
See [grant migration and Locks integration](migrations/2600-grant-auth-and-locks.md) for release checks.

### Passkey association files (server-side)

The `.well-known` passkey association routes (`/.well-known/assetlinks.json` and `/.well-known/apple-app-site-association`) read three optional server-side runtime environment variables validated in `src/libs/passkey/association.ts`:

- `PASSKEY_ANDROID_CERT_SHA256`: comma-separated 32-byte colon-delimited SHA-256 APK signing certificate fingerprints (`XX:XX:...:XX`). Production deployments must use Pubky Ring's release signing fingerprints only.
- `PASSKEY_ANDROID_PACKAGE`: optional Android application ID (defaults to `to.pubky.ring`).
- `PASSKEY_IOS_APP_IDS`: comma-separated Apple App IDs (`<10-char TEAM_ID>.<bundle.id>`).

All three fail closed: any malformed fingerprint, package name, or App ID causes the endpoint to serve an empty list rather than partial or invalid entries.

### Embedded Shop

Shop navigation always opens the same-origin `/shop` shell and embeds Shop at `/shop-embed`. New Ring/Bitkit and Passport approvals include Shop/Chat storage scopes; root grants (`/:rw`) saved by the former recovery-key sign-in still restore and cover them. There is no enable flag or external Shop URL. Deploy compatible App and Shop builds, the proxy, and Shop's BFF together, and verify BFF readiness before promoting the deployment. At sign-out App also ends the marketplace sessions Shop persisted in `localStorage` at the transaction service, which needs `marketplaceUrl` (`PUBKY_RUNTIME_MARKETPLACE_URL`, the same origin the Shop reads from the same-named variable). It is optional and has no deployed default: unset, App logs a warning and the sessions expire on their own after 24 hours. Preview deployments leave it unset on purpose, because the staging service's CORS allowlist does not include preview origins and the browser would block the request. Local dev defaults to `http://localhost:3100`; an explicit blank value disables the revocation. A later BFF outage shows an unavailable state that retries automatically; see [Shop embedding](shop-embedding.md) and [ADR 0025](adr/0025-same-origin-shop-session.md). Local development can set `SHOP_EMBED_PROXY_ORIGIN=http://localhost:3001` for a prefix-preserving Next rewrite; this build-tool setting is ignored in production.
