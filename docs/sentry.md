# Observability (Sentry + Pulse)

How errors and performance data leave Pubky App. Sentry is the primary sink (browser, server and edge). Pulse (`@synonymdev/pubky-pulse-web`) is an optional, consent-gated, browser-only second sink for anonymous usage and errors — see [Pulse](#pulse-browser-only-second-sink) below, and [environment.md](environment.md) for its configuration and consent flow.

## What is captured

| Source                                               | Mechanism                                                                                                                                                                         | Sink           |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Every `Err.*` factory call                           | `captureAppError(error)` inside `createAppError()` (one call per AppError; structured tags: `error.category`, `error.code`, `error.service`, `error.operation`, `error.trace_id`) | Sentry + Pulse |
| Unhandled browser JS exceptions                      | Sentry `globalHandlers` integration (auto); Pulse `captureUnhandled` (auto)                                                                                                       | Sentry + Pulse |
| Unhandled promise rejections                         | Sentry `globalHandlers` integration (auto); Pulse `captureUnhandled` (auto)                                                                                                       | Sentry + Pulse |
| Server Component / Route Handler / middleware errors | `onRequestError = Sentry.captureRequestError` exported from `src/instrumentation.ts` (Next.js 15+)                                                                                | Sentry         |
| Route segment render errors                          | `Sentry.captureException(error)` + `Pulse.captureException(error)` in the `useEffect` of `src/app/error.tsx`                                                                      | Sentry + Pulse |
| Root layout render errors                            | the same pair in the `useEffect` of `src/app/global-error.tsx`                                                                                                                    | Sentry + Pulse |
| Replay (masked)                                      | `replayIntegration({ maskAllText, blockAllMedia, maskAllInputs })` on errored sessions                                                                                            | Sentry         |
| Browser screen views                                 | Pulse `trackPageViews`, pathnames mapped to route templates by `pulseScreenName` in `src/libs/observability/pulse.ts`                                                             | Pulse          |

Every `Pulse.*` capture call is a no-op until `Pulse.init()` runs, and it never runs outside the browser or without consent — so a `Sink` of "Sentry + Pulse" means Sentry always, Pulse only in a consenting browser.

### Social v1 migration (`socialMigration`)

The migration gate (ADR-0026) captures one event per (account, code) per page for a run that did not pass: `Err.server(SERVICE_UNAVAILABLE)` for an unreachable or full homeserver, `Err.server(UNKNOWN_ERROR)` for an unsupported epoch or a thrown engine error, `Err.auth(FORBIDDEN)` for a scope refusal after adoption, and `Err.network(CONNECTION_FAILED)` for a failed load of the migrator's chunk (code `ENGINE_LOAD`, the import rejection as the cause; `HomeserverService.migrateToSocialV1` throws that failure uncaptured so this guard decides the single capture, see `docs/error-handling.md`). The context carries status, code, attempt and the per-outcome counts only; a thrown engine error is described by `errorName`, `kind` and `status` (no message, no `cause`; `errorName` because the scrubber redacts every `name` key). The report's `skipped` paths, `notes`, `droppedValues` and `current` are the user's own file names and never leave the browser (`src/libs/social-migration/report-telemetry.ts`). A finished run with skips is `Logger.info` only.

### Data model refusals (`ErrorService.SocialSpecs`)

A refusal by `pubky-social-specs` (a limit, an invalid reference, an unknown kind) reaches Sentry as `Err.validation(INVALID_INPUT)` tagged `error.service: pubky-social-specs`, built by `toSpecsValidationError` in the pipe that called the package (`src/core/pipes/specs.errors.ts`; three sites catch the package's `ValidationError` and re-map it by hand, and other app-side validations tag the same service without a package throw, see `docs/error-handling.md`). Its context holds the package's structured `code`, `field` and `limit` plus what the caller passed as its context: the owner key, the post or file id, the URI, and for a tag the label and for a file its name. Keys and `pubky://` URIs are redacted by the scrubber (_Privacy_); a post body is never attached. A new caller keeps to identifiers and must not add free text.

## Capture rule

> Throw via `Err.*` factories. Do **not** call `Sentry.captureException` or `Pulse.captureException` directly anywhere except the single `Pulse.captureException` inside `createAppError()` (`src/libs/error/error.factories.ts`) and the two boundaries `app/error.tsx` and `app/global-error.tsx` — and in those two files only for non-`AppError` instances.

The `Err.*` factories already log once and capture once into each sink — adding extra `Sentry.captureException` or `Pulse.captureException` calls causes duplicate issues in that dashboard. Anything that bubbles to the browser global handler is captured automatically by both SDKs; the server `onRequestError` hook reaches Sentry only.

### Capture happens at construction, once per error chain

`createAppError` calls `captureAppError`, then `Pulse.captureException`, **when the `AppError` is built**, before any `catch` block runs. Both sit after the once-per-chain guard. Two consequences:

- **Once per chain (ADR-0015 §5.1 Challenge 1).** If `params.cause` is, or wraps via `Error.cause`, an `AppError`, the wrapper is _not_ captured — the root already reached both sinks with the most precise stack and context. The wrapper's `Logger.error` line is still emitted for local logs. Wrapping a root that a drop rule suppressed therefore stays suppressed.
- **Downstream mitigations do not reduce Sentry volume.** Lowering a `Logger` level (`Logger` has no Sentry sink), re-tagging a category at the throw site, handling the error more gracefully in a `catch`, or `event.preventDefault()` on an unhandled rejection all run _after_ the event was sent. The only ways to keep an expected `AppError` out of Sentry are to avoid creating it (handle the expected state before `Err.*`, see _OG metadata enrichment_ below) or to add a drop rule.
- **The same decision is enforced in `beforeSend`.** The factory only controls its own `captureException` call. An `AppError` that escapes as an unhandled rejection (a fire-and-forget `void controller.action()` in a click handler) reaches the SDK again through `globalHandlers`, and Sentry's dedupe works per error _object_, not per cause chain — so a wrapper would produce a second, untagged event and a rule-dropped root would be sent after all. `filterAndScrubErrorEvent` in `sentry.ts` therefore re-applies both predicates (`shouldDropCapturedExceptionFromSentry`) to `hint.originalException` before scrubbing. For a browser error, both sinks and the global toast handler recognize the Facebook Android navigation logger’s Java bridge error (PUBKY-APP-M9) by its exact message and throwing source. Sentry can also use the normalized throwing frame. An app bundle raising the same message remains reportable.

### Adding a drop rule (`APP_ERROR_DROP_RULES` in `sentry.utils.ts`)

Drop rules implement the `shouldReportToSentry` predicate from ADR-0015 §5.1 Challenge 3. Before adding one:

1. **Trace the pipeline, don't guess the shape.** Find where the error is materialised (`safeFetch`, `httpStatusCodeToError`, homeserver `handleError`, a model `Err.database`, …) and read the `service` / `operation` / `category` / `code` / `context.statusCode` it actually sets. Example: an SDK connect failure with no status code goes `handleError` → `httpStatusCodeToError(500)` → `Err.server(INTERNAL_ERROR)`, so a rule matching `ErrorCategory.Network` would never fire.
2. **Match on codes and tags, not message text.** `error.message` comes from third-party SDKs and changes between versions.
3. **Scope it to one operation.** If the operation tag is `'unknown'`, tag the throw site first (e.g. `additionalContext.operation`), so unrelated errors from the same service stay reportable.
4. **Test through the pipeline.** The rule's test must obtain its fixture by running the real code path (`safeFetch` with a mocked `fetch`, the service method with a mocked SDK, `Err.*` with an `AppError` cause) and then assert `shouldDropAppErrorFromSentry(caught)`. A test that hand-builds `new AppError({...})` proves nothing about production. Add a negative case for the closest reportable neighbour (same operation, different category; same category, different operation).
5. **Record the Sentry short IDs** in the rule's `reason` so the decision can be revisited against real data.
6. **Keep a signal for the persistent case.** A rule drops every instance that matches, including the ones that mean an outage. Either make the drop conditional on evidence the failure was expected (the `aborted-requests` rule only fires when `context.signalAborted` shows _our_ `AbortSignal` fired, set by `safeFetch`; browser-driven aborts stay reportable), or have the owner of the retry loop escalate once after a threshold. `HomeserverEventStreamCoordinator` does the latter: routine `subscribeUserEventStream` failures are dropped, but after `HOMESERVER_EVENT_STREAM_FAILURE_ALERT_THRESHOLD` consecutive failures it constructs one `Err.server(SERVICE_UNAVAILABLE)` under the operation `homeserverEventStreamExhausted`, with the stream's paths in its context. Define "consecutive" carefully: a connection counts as healthy once it delivered an event _or_ stayed open for `HOMESERVER_EVENT_STREAM_HEALTHY_AFTER_MS` (a healthy idle stream never completes a read), and every way a connection can end must apply that verdict — a throw, a clean close, and a controlled teardown (hide/show, route or auth change). A clean close before the connection proved healthy is a failed iteration, otherwise a homeserver that accepts and immediately closes every subscribe reconnects forever without reporting; a healthy connection torn down deliberately still clears the streak, otherwise earlier failures survive a hide/show cycle. The streak is scoped to the signed-in user so a second user's outage is neither hidden by nor inherits the first one's. That escalation must **not** pass the dropped error as `cause` — the once-per-chain guard would treat it as a wrapper and skip capture; put the last error's code/operation in `context` instead. The third way is to report the first failure of each streak and tag the repeats with `context.reportSuppressed` where the error is built, so a rule drops only the tagged ones. `rate-limit-repeat-reports` does this per service/operation per throttling window (`httpStatusCodeToError` claims the first 429 and tags the rest). `locks-unlock-poll-repeat-reports` does it per polling loop: `addLoop` in `usePayToUnlock` counts a loop's consecutive failed reads and passes `{ callSite, reportSuppressed }` down as the context of the AppError `LocksService` builds. There a streak ends on any answer from the Lock Server (a null task included), a return to the tab, or a new wait; a failure from a read still out when the reader came back does not reopen it. The tag must be set at construction, since capture happens there, and the `callSite` values live in `sentry.constants.ts` so a rename cannot leave the rule behind. A streak does not tell failures apart, so say in the rule's `reason` what a repeat can hide.

Global-handler noise that is not an `AppError` (extension `inpage.js`, native webview bridge scripts) belongs in `ignoreErrors`, with a pattern specific enough to match only the third-party message.

One app-side error is in the list too: `WEBASSEMBLY_MISSING_ERROR_PATTERN`, the `ReferenceError` of a browser without WebAssembly (some in-app browsers, privacy modes that turn it off). The chunk that imports `@synonymdev/pubky` cannot be evaluated there, `ErrorFallback` shows the unsupported-browser notice (`BrowserUnsupported`), and `GlobalErrorHandlerProvider` shows no toast for it. The pattern matches only the two spellings of "WebAssembly does not exist"; a browser that has WebAssembly and refuses the SDK's synchronous compile (`RangeError: WebAssembly.Compile is disallowed on the main thread`) stays reported, because the SDK can fix that one.

`BROWSER_INJECTED_ERROR_PATTERNS` is the subset shared by `OBSERVABILITY_IGNORE_ERRORS` and
`GlobalErrorHandlerProvider`: known wallet/bridge injection errors produce neither an app toast nor an app log.
The toast handler does not apply the broader telemetry ignore list, so app network, abort and chunk-loading
failures retain their existing feedback. Empty filenames and third-party source URLs alone do not suppress a toast.
The provider also ignores `Script error.` and the Firefox iOS password-autofill message when the browser supplies
no error value, filename, line or column. A worker exception can reach the page with a message and source location
but no error object. The provider logs those details and shows the usual generic error toast.

The two route-segment error boundaries (`app/error.tsx`, `app/global-error.tsx`) guard their `Sentry.captureException` and `Pulse.captureException` calls with `if (!(error instanceof AppError))` so an `AppError` thrown during render isn't captured twice (once by the factory, once by the boundary).

### Stale chunk recovery after a deploy

A tab left open across a deploy keeps the previous build's asset manifest, so a chunk it lazily loads can fail with `ChunkLoadError` (`Loading chunk <id> failed.`). Both boundaries recognise it (`isChunkLoadError`) and reload the page once to pick up the current build, so the missing chunk exists again.

- The reload is a `chunk-load` breadcrumb, never a captured error: it is expected after a deploy and self-heals. The usual `Logger.error` line and `captureException` call are skipped for it.
- `claimStaleChunkReload` writes the running `NEXT_PUBLIC_APP_VERSION` to `pubky-app:chunk-load-recovery` in `sessionStorage` **before** reloading. A genuinely broken build (the chunk is missing from the deployed artifact too) therefore reloads once, fails again, and stays on the terminal error UI instead of looping; a tab that survives a second deploy can recover again.
- When `sessionStorage` is unavailable (private mode, disabled storage) nothing is written and no reload happens: without a durable guard the reload could loop forever, so the boundary keeps its terminal error state.
- `src/libs/chunk-load/chunkLoadRecovery.ts`

For future Server Actions, wrap with `Sentry.withServerActionInstrumentation('actionName', { headers: await headers() }, async () => { ... })` so server-action errors are captured and traces stitch with the client.

### OG metadata enrichment

`/api/og-metadata` is best-effort link-preview enrichment. Expected external outcomes should normally be handled before
`Err.*` creation so they do not create Sentry issues:

- Expected remote failures such as forbidden/not-found/gone pages, non-HTML content, DNS failure, network failure,
  timeout, rate limiting, or remote 5xx return fallback metadata.
- Invalid user URLs return a normal `400` response from the controller/route without `Err.validation`.
- `og:image` normalization uses non-throwing DNS safety checks, so invalid image URLs, DNS failures, and private image
  IPs simply remove the image from otherwise valid page metadata.
- A target that resolves into a private range is refused by the SSRF guard and returns fallback metadata
  (`blocked_ip`): a pasted private-network link is expected input, not a bug. A body that exceeds the 5MB cap, stalls
  past the read deadline, or dies mid-stream is fallback metadata too (`body_too_large`, `body_timeout`,
  `body_unreadable`).
- Security/anomaly cases on the main page fetch path, such as non-HTTP redirects, redirect loops, and parser/runtime
  surprises remain reportable through `Err.*`.

Shop listing previews also return fallback metadata for unavailable pages. Because `safeFetch` creates errors before
that fallback runs, the `shop-listing-metadata-transport` rule drops only network and timeout errors from
`Shop/fetchListingMetadata`. Local error logs remain; Shop readiness, cleanup, authentication, and payment operations,
plus other error categories on the metadata operation, remain reportable.

External resource cards (Pinakes) fall back to the plain link preview on any failure. The `pinakes-transport` rule
drops network and timeout errors from every `Pinakes` operation (all are optional: the card reads, and
`POST /v1/resolve`, which asks Pinakes to read a link and sends nothing else). Their `context.url` names the endpoint
only: `PinakesService` passes it to `safeFetch` as `reportUrl`, so a request's query (the post's link) is in no error
context and in no console argument, as in its HTTP errors. Pinakes HTTP errors other than the 404 "no card" answer,
which never becomes an `AppError`, remain reportable.

The tag bar of an external resource card reads its tags from Nexus by the link, and its counts and the batched read
of the links on screen (`POST /v1/stream/resources/by_ids`) are the same read under the same operation
(`fetchResourceTagsByUri`, `NEXUS_RESOURCE_TAGS_OPERATION`). The `nexus-resource-tags-transport` rule drops network
and timeout errors of that operation only: one per link on every feed view, mostly from the viewer (offline, a stalled
connection). Their `context.url` names the endpoint only, as in its HTTP errors: the by-uri read passes it to
`safeFetch` as `reportUrl`, so its query (the post's link and the viewer) is in no error context. Its HTTP errors and
every other Nexus operation remain reportable.

The `/api/x-post` route's read of an X post (`NextJsXPostService`, `nextjs-server` / `fetchXPost`) never throws: X
failing answers the route's 502 and the post keeps its way out to X. The failure is reported all the same, with no drop
rule: no answer (`safeFetch`: a failed connection, or the 6 s deadline, which `AbortSignal.timeout` rejects as a
`TimeoutError` and `safeFetch` maps to a Network code; its context carries X's address with the post's ID, which is
public, and nothing of the viewer's) and a 429 or 5xx (`httpResponseToError`, built but not thrown, naming X's address
without the post; the first 429 a minute, `rate-limit-repeat-reports`). What `safeFetch` covers ends when the headers
arrive: a 200 whose body is no post's JSON (`not JSON`, `not an object`: a challenge or HTML page) or cannot be read
whole (`body_too_large`, or `body_unreadable` for a body broken off or cut by the same deadline) is reported by the
service itself, a Server `INVALID_RESPONSE` built but not thrown, with X's address without the post, the status and
that reason in its context, and nothing of X's body. X having no such post (a 404, any other client error, a JSON
object that is no post) is a state and builds no error. `XPostApplication` asks X nothing for 30 s after a
failed read (`X_POST_PAUSE_MS`), so an outage reports at most the reads in flight between two pauses
(`X_POST_MAX_IN_FLIGHT`), never one per request.

The `/api/og-metadata` fallback paths use `Logger.warn`, which is currently platform/server logging. Sentry Logs are disabled in this app, so
these warnings are not Sentry aggregate events unless logging infrastructure is enabled separately.

### Known quirk: render-time errors emit 2 events in React 19

When an `AppError` is thrown synchronously during React render (as opposed to event handlers, effects, or application-layer code), React 19 attempts to re-render the failing component once before handing off to the error boundary. Each render invocation runs the `throw Err.*(...)` expression afresh, constructing a new `AppError` and routing through `captureAppError` — producing **2 Sentry events** within ~30 ms.

Both events share identical fingerprints, so Sentry groups them into a **single issue** — triage and alerting are unaffected, only the raw event count is inflated. This pathology is limited to synchronous render throws; event-handler, effect, Server Action, and application-layer throws all emit exactly one event.

See [React 19's `onRecoverableError` docs](https://react.dev/reference/react-dom/client/createRoot#parameters) for the retry semantics. If event-quota inflation ever becomes a concern, the fix is a short-window LRU in `captureAppError` keyed on `${service}:${operation}:${message}`.

## Pulse (browser-only second sink)

Pulse is opt-in twice over: it does nothing without `PUBKY_RUNTIME_PULSE_CLIENT_KEY`, and nothing until the visitor accepts the analytics banner. Until `Pulse.init()` runs, every `Pulse.*` capture call is a silent no-op — including on the server, where the SDK never initializes, so a server-side `Err.*` reaches Sentry only. (`Pulse.reset()` is the exception: it deletes stored `pulse.*` state even on a page that never initialized, which is how a returning tab cleans up.) `initializePulseConsent()` in `src/libs/observability/pulse.ts` installs the gate from `src/instrumentation-client.ts` before any app code runs, and it resets with whichever scope the situation calls for: a withdrawal calls `Pulse.reset()`, which disables collection without flushing and deletes the browser-wide anonymous id, session and queued events, while a tab whose own state merely predates a consent that still stands calls `Pulse.reset({ scope: 'tab' })`, which deletes that tab's client and session and leaves the shared id and the queued events other tabs recorded under the current consent alone. The SDK falls back to the browser-wide deletion whenever the narrower one cannot be confirmed, so the failure mode deletes more, not less. The consent storage, the cross-tab generation marker and the user-facing controls are documented in [environment.md](environment.md).

- **One drop policy for both sinks.** `beforeSendPulse` re-applies `shouldDropCapturedExceptionFromSentry` and `sanitizeForSentry` from `sentry.utils.ts` to every event, so a rule added to `APP_ERROR_DROP_RULES` and a key added to the scrubber cover Sentry and Pulse together. Nothing Pulse-specific should be filtered elsewhere. `beforeSendPulse` also drops everything once consent is withdrawn, or when this tab's Pulse state predates the current consent.
- **One `ignoreErrors` list.** Both initializers spread `OBSERVABILITY_IGNORE_ERRORS` from `sentry.constants.ts`; add a noise pattern there, never in one SDK's options, or the two dashboards drift.
- **No raw error context.** Only `category`, `code`, `service`, `operation` and `trace_id` are copied onto the event; the `AppError` and its `context` are never spread.
- **No fetch-level network tracking.** `networkTracking` stays off: the SDK's own request events are emitted before `beforeSend` sees an `AppError`, so they would bypass the drop rules. Network failures still arrive, as the `AppError`s the app throws for them.
- **Screen names are an allowlist.** `pulseScreenName` maps a pathname to one of the declared route templates and falls back to `/unknown`, so a pubky, post id or invite code never becomes a screen name. Add new routes to that list, never a raw pathname.
- **Device fields are spelled out.** `deviceInfo: { os: true, browser: true, language: false }`: the SDK stamps the operating-system and browser/device strings it parses from the user agent (what makes a browser-only error actionable, and what the banner names), and no `locale` / `preferred_language`.
- **Pulse is off when** `NODE_ENV=test`, `VITEST` is set, the **runtime** config has `testnet=true`, no **runtime** client key is configured, or consent is not `accepted` — the same test/testnet gates Sentry uses.

There is deliberately no `capturePulseException` funnel mirroring `captureAppError`: `beforeSendPulse` runs on every path into the SDK (factory captures, boundary captures and its own unhandled handlers), so it is already the single policy point.

## Files

- `src/instrumentation.ts` — server runtime dispatch + `onRequestError` + boot-time runtime-config fail-fast
- `src/instrumentation-client.ts` — browser init + Replay + `onRouterTransitionStart` + `initializePulseConsent()`
- `src/sentry.server.config.ts` / `src/sentry.edge.config.ts` — runtime-specific init
- `src/libs/observability/sentry.ts` — single source of truth (`shouldEnableSentry`, `getSentryInitBase`, `captureAppError`). Sentry is off when `NODE_ENV=test`, `VITEST` is set, the **runtime** config has `testnet=true`, or no **runtime** DSN is configured. If the runtime config cannot be resolved at all, the gate returns `false` instead of throwing (the capture funnel must never mask the original boot error).
- `src/libs/observability/sentry.constants.ts` — `OBSERVABILITY_IGNORE_ERRORS`, the one noise policy both Sentry and the optional Pulse sink spread into their SDK `ignoreErrors`; add a pattern here, never in a single initializer
- `src/libs/observability/pulse.ts` — Pulse init, the consent gate, the screen-name allowlist and `beforeSendPulse`
- `src/libs/observability/pulse-consent.ts` — the stored consent choice and its generation, the availability gate, and the cross-tab subscription
- `src/libs/error/error.factories.ts` — `createAppError()` calls `captureAppError(error)` after `Logger.error`, then `Pulse.captureException(error)`
- `next.config.ts` — wrapped by `withSentryConfig(...)` for SDK wiring only; source-map upload is disabled (see below)

## Environment variables

All Sentry and Pulse values are part of the **optional runtime-config tier** ([ADR 0018](adr/0018-runtime-sentry-and-decoupled-source-maps.md)): set `PUBKY_RUNTIME_SENTRY_*` / `PUBKY_RUNTIME_PULSE_*` on the deployed container, or in `.env.local` for local dev. Schema and defaults live in `src/libs/runtime-config/runtime-config.schema.ts`.

| Variable                                            | Runtime                 | Required?                                                                                                     |
| --------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| `PUBKY_RUNTIME_SENTRY_DSN`                          | browser + server + edge | Optional. Empty/unset disables Sentry entirely.                                                               |
| `PUBKY_RUNTIME_SENTRY_ENVIRONMENT`                  | all                     | Optional. Defaults to `NODE_ENV`.                                                                             |
| `PUBKY_RUNTIME_TESTNET`                             | all                     | When `true`, Sentry and Pulse are disabled (CI E2E / testnet deploy).                                         |
| `PUBKY_RUNTIME_SENTRY_TRACES_SAMPLE_RATE`           | all                     | Optional. Default `0.1`.                                                                                      |
| `PUBKY_RUNTIME_SENTRY_REPLAYS_SESSION_SAMPLE_RATE`  | browser                 | Optional. Default `0.0` (record only on error).                                                               |
| `PUBKY_RUNTIME_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE` | browser                 | Optional. Default `1.0`.                                                                                      |
| `PUBKY_RUNTIME_PULSE_CLIENT_KEY`                    | browser                 | Optional. Empty/unset disables Pulse entirely. Public, write-only `pulse_client_…` key — never an admin key.  |
| `PUBKY_RUNTIME_PULSE_ENDPOINT`                      | browser                 | Optional. Overrides the SDK's hosted ingest host (`https://ingest.pubkypulse.com`); self-hosters must set it. |

`SENTRY_AUTH_TOKEN` / `SENTRY_ORG` / `SENTRY_PROJECT` are optional Docker build inputs used only for source-map upload. They are never app runtime config and are not required to build or run the public image. The release tag comes from `NEXT_PUBLIC_APP_VERSION`: local builds fall back to the package version, while Docker CI sets it to the commit SHA so SDK events and uploaded maps use the same release.

## Source maps

The public Docker image remains buildable **without** Sentry credentials. Docker builds always inject Debug IDs, and upload source maps only when Sentry build credentials are provided ([ADR 0018](adr/0018-runtime-sentry-and-decoupled-source-maps.md)):

1. `next.config.ts` generates maps for every build (`productionBrowserSourceMaps` + `experimental.serverSourceMaps`) and disables the plugin upload (`sourcemaps.disable: true`, `release.create: false`).
2. The Dockerfile builder stage runs `npx sentry-cli sourcemaps inject` over `.next` and over the nested `.next/standalone/.next` (hidden directories are skipped by the walker) — offline, deterministic Debug-ID stamping of chunks and maps. `@sentry/cli` is a pinned direct devDependency: since SDK v11 `@sentry/nextjs` no longer pulls it in transitively (its bundler plugins use the separate `sentry` CLI package), so without it `npx sentry-cli` fails the image build.
3. If `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT` are present, the Dockerfile uploads `.next` source maps with `--release="$NEXT_PUBLIC_APP_VERSION"`.
4. The runner stage deletes `*.map` under `.next/static` (browser maps must not be publicly served); standalone server maps stay for readable Node stack traces.

Third-party deployers get unsymbolicated events unless they obtain the maps for their image version and upload them to their own org (publishing maps as a release artifact is the recommended follow-up).

## Privacy

Pubky App is decentralized social — strict defaults:

- No SDK-collected PII by default: v11 replaced `sendDefaultPii` with `dataCollection`, whose defaults collect
  **more** (browser `infer_ip: 'auto'` lets Relay infer the connecting IP; the server RequestData integration
  attaches `user.ip_address` and IP-bearing headers such as `x-forwarded-for`). `getSentryInitBase()` sets the
  vendor migration guide's v10-preserving mapping (`userInfo: false`, `cookies: false`, no HTTP bodies, a deny
  list for PII-shaped header/query keys), so no IP inference and no IP/cookie/header PII is attached in any
  runtime (browser, server, edge).
- Replay: `maskAllText: true`, `maskAllInputs: true`, `blockAllMedia: true`, `networkCaptureBodies: false`
- Secret-bearing UI (the recovery phrase backup dialog) carries the `sentry-block` class, which removes its DOM from
  the Replay recording. `beforeBreadcrumb` (`dropBlockedUiBreadcrumb`) drops the `ui.*` breadcrumbs raised inside it,
  but that covers only the SDK breadcrumb trail: Replay's own click events are built from the target's id and classes
  with no block check and never pass `beforeBreadcrumb`. So element ids and classes must never carry user secrets;
  key them by position. That is the required control, `sentry-block` and the filter are defence in depth.
- `beforeSend` defensively redacts user identifiers and user-provided data from app-controlled payloads:
  `email`, `phone` / `phoneNumber`, `name`, `firstName`, `lastName`, `displayName`, `username`, `bio`, `file`,
  `user`, raw Pubky public keys, `pubky://...` URIs, compact Pubky URLs, and `_pubky.` HTTP hostnames.
- `captureAppError()` sanitizes `error.context` before attaching it to Sentry. New `Err.*` contexts must avoid raw user
  data unless the key is covered by the scrubber in `src/libs/observability/sentry.utils.ts`.
- Pulse events pass through that same scrubber in `beforeSendPulse`; they carry no bodies, no replay, no raw error
  context and no user id — `Pulse.setUser` is never called, so every event is anonymous.

Never call `Sentry.setUser({ email, ... })` or `Pulse.setUser(...)`. If user attribution is ever needed, use the user's Pubky public key as `id` only.

### Tracing scrubbing (`beforeSendTransaction`, `beforeSendSpan`)

`getSentryInitBase()` pins `traceLifecycle: 'static'` (SDK v11 defaults to streamed spans, which
ignores `beforeSendTransaction` and changes the `beforeSendSpan` payload to `StreamedSpanJSON`), so
`beforeSendSpan` is wrapped in `withStaticSpan` and keeps the `SpanJSON` contract below.

Tracing payloads carry user-controlled URL strings (route names, fetch URLs, root-span data) that
the error-only `beforeSend` does not see. Two additional hooks in `src/libs/observability/sentry.ts`
cover them:

- **String-only walker** (mutates in place; no key-based redaction — SDK uses `name` etc. for
  structural data) runs over: `event.transaction`, `event.request`, `event.contexts.trace.data`,
  `span.description`, `span.data`.
- **Keyed `sanitizeForSentry`** (copy-on-write) runs over the AppError-shaped attachments that may
  surface on transactions: `event.extra`, `event.user`, `event.contexts['error.context']`.

Deliberately untouched: `event.tags` (app-controlled operational labels — `error.category`,
`error.code`, `error.service`, `error.operation` are enum-shaped), SDK-structural contexts
(`browser`, `runtime`, `os`, `device`), and `event.spans[]` (each child span flows through
`beforeSendSpan` already; double-walking would be redundant and risks double-scrubbing).

## Disabled / deferred features

| Feature                      | Status   | Why                                                                                                                 |
| ---------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------- |
| Sentry Logs                  | Disabled | Repo uses a custom `Logger`; routing through `Sentry.logger.*` adds no value today.                                 |
| Profiling                    | Disabled | Requires `Document-Policy: js-profiling` header; revisit if performance hunts need it.                              |
| AI Monitoring                | N/A      | No OpenAI/Anthropic/Vercel AI SDK calls in this codebase.                                                           |
| Crons                        | N/A      | No scheduled jobs.                                                                                                  |
| `tunnelRoute: '/monitoring'` | Deferred | Would require adding `middleware.ts` to exclude the path. Revisit if Sentry shows ad-blocker drops.                 |
| Pulse `networkTracking`      | Disabled | Its fetch-level events are emitted before `beforeSend` can see an `AppError`, so they bypass the shared drop rules. |

## Verification

To verify a deployment, open the `/sentry-test` harness (reachable everywhere except real
production) and trigger each capture path. The diagnostics card shows the resolved runtime
settings, including **Client SDK initialized** (`Sentry.getClient()`), which catches the
silent-failure mode where Sentry is enabled but the browser SDK never initialized because
`window.__PUBKY_CONFIG__` was not injected before `instrumentation-client.ts` evaluated.

Then inspect recent Sentry events for the configured environment and confirm the
**source maps** resolve (original `.tsx`/`.ts` frames, not minified bundle names) and the **`release`**
tag matches `NEXT_PUBLIC_APP_VERSION` for the build under test.
