import { INLINE_MEDIA_UPLOAD_REJECTION_NAME } from '@/hooks/useInlineMediaUpload/useInlineMediaUpload.types';

const Z32_ALPHABET = 'ybndrfg8ejkmcpqxot1uwisza345h769';

/**
 * Replay's default block class. Its subtree is removed from the Replay DOM recording, and `beforeBreadcrumb` drops
 * the SDK `ui.*` breadcrumbs it raises. Replay's own click events still carry the target's id and classes, so ids and
 * classes inside a blocked subtree must stay free of secrets.
 */
export const SENTRY_BLOCK_SELECTOR = '.sentry-block';

export const PUBKY_REDACTED = '[redacted: pubky identifier]';
export const EMAIL_REDACTED = '[redacted: email]';
export const PHONE_REDACTED = '[redacted: phone]';
export const SENSITIVE_VALUE_REDACTED = '[redacted: sensitive field]';

export const RAW_PUBKY_PATTERN = new RegExp(`\\b[${Z32_ALPHABET}]{52}\\b`, 'gi');
export const PUBKY_URI_PATTERN = /\bpubky:\/\/[^\s"'<>]+/gi;
export const PUBKY_HTTP_HOST_PATTERN = /\bhttps?:\/\/_pubky\.[^\s"'<>]+/gi;
export const PUBKY_COMPACT_URI_PATTERN = new RegExp(`\\bpubky[${Z32_ALPHABET}]{52}(?:\\/[^\\s"'<>]*)?`, 'gi');
export const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
export const PHONE_PATTERN = /\+?\d[\d\s().-]{7,}\d/g;
export const NEXUS_POST_TAGS_PATH_PATTERN = /^\/v1\/post\/[^/]+\/[^/]+\/tags$/;
/** `operation` tag set by `HomeserverService.subscribeUserEventStream`; matched by a Sentry drop rule. */
export const HOMESERVER_EVENT_STREAM_SUBSCRIBE_OPERATION = 'subscribeUserEventStream';
/**
 * `operation` tag of `NexusResourceService.fetchTagsByUri` (the tags on an external resource);
 * matched by the `nexus-resource-tags-transport` drop rule.
 */
export const NEXUS_RESOURCE_TAGS_OPERATION = 'fetchResourceTagsByUri';
/**
 * `callSite` tags the Pay to Unlock polling loops put on their Lock Server reads; matched by the
 * `locks-unlock-poll-repeat-reports` drop rule, so a rename here cannot leave the rule behind.
 */
export const LOCKS_UNLOCK_POLL_CALL_SITES = {
  payment: 'payToUnlockPaymentPoll',
  connection: 'payToUnlockConnectionPoll',
} as const;
export type TLocksUnlockPollCallSite = (typeof LOCKS_UNLOCK_POLL_CALL_SITES)[keyof typeof LOCKS_UNLOCK_POLL_CALL_SITES];

export const SENSITIVE_CONTEXT_KEYS = new Set([
  'avatar',
  'bio',
  'displayname',
  'email',
  'file',
  'firstname',
  'image',
  'lastname',
  'name',
  'phone',
  'phonenumber',
  'publickey',
  'pubky',
  'signature',
  'user',
  'userid',
  'username',
]);

/**
 * Known injected-script failures shared by the global toast handler and both error sinks.
 * Keep these specific to scripts outside the app; telemetry-only noise belongs in the list below.
 * No /g or /y flags: every consumer must get the same result on repeated messages.
 */
export const BROWSER_INJECTED_ERROR_PATTERNS: readonly RegExp[] = [
  // Native webview bridges (pubky-ring iOS/Android hosts) inject scripts that
  // talk to `window.webkit.messageHandlers` / the Android JavascriptInterface.
  // When the host tears the bridge down mid-navigation those injected scripts
  // throw from frames outside our bundle (PUBKY-APP-B6/B7/CJ). Nothing in the
  // app references the bridge (see rg for `messageHandlers`), so there is no
  // call site to guard — the patterns are specific to the host's messages.
  /window\.webkit\.messageHandlers/,
  /Java object is gone/,
  /Java exception was raised during method invocation/,
  // MetaMask (and similar wallets) inject `inpage.js` into every page; it
  // rejects with "Failed to connect to MetaMask" when the extension is
  // disabled mid-session (PUBKY-APP-8G). Not our code.
  /Failed to connect to MetaMask/,
  // Brave iOS updates these Ethereum provider properties even when no
  // provider was injected (brave/brave-browser#58670, pubky/pubky-app#2845).
  // Match the failing assignment, not arbitrary wallet access or app errors.
  /undefined is not an object \(evaluating ['"]window\.ethereum\.(?:chainId|networkVersion|selectedAddress)\s*=/,
];

/**
 * The error a browser without WebAssembly throws when the chunk that imports `@synonymdev/pubky` is
 * evaluated (the SDK compiles its WASM at module scope): `Can't find variable: WebAssembly` in
 * Safari, `WebAssembly is not defined` in Chromium and Firefox. `ErrorFallback` shows the
 * unsupported-browser notice for that browser, so neither sink reports the error and the global
 * handler shows no toast for it. Every other WebAssembly failure stays reportable, including a
 * browser that has WebAssembly and refuses the synchronous compile (`RangeError`).
 */
export const WEBASSEMBLY_MISSING_ERROR_PATTERN = /Can't find variable: WebAssembly|WebAssembly is not defined/;

/**
 * Browser notices that reach `window.onerror` with no error object, although nothing failed. Chrome reports a
 * ResizeObserver loop this way (it hands the sizes it could not deliver to the next frame). The global toast
 * handler logs these at debug level and never toasts them; both error sinks already ignore them.
 * No /g or /y flags.
 */
export const BROWSER_NOTICE_PATTERNS: readonly RegExp[] = [
  /^ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)/,
];

/**
 * Noise neither error sink reports. `getSentryInitBase()` and `initPulse()` both spread this list into
 * their SDK's `ignoreErrors`, so the two sinks cannot drift onto different noise policies; add a pattern
 * here, never in one initializer. Matching differs slightly per SDK (Sentry tests the exception type and
 * value, Pulse the message and `type: message`), but the patterns are the same. No pattern may carry a
 * /g flag: Sentry calls `.test()` on the instance stored here, so a stateful `lastIndex` would make
 * matching order-dependent. (Pulse clones every RegExp at init, so only Sentry is exposed.)
 */
export const OBSERVABILITY_IGNORE_ERRORS: readonly (string | RegExp)[] = [
  'ResizeObserver loop limit exceeded',
  'ResizeObserver loop completed with undelivered notifications',
  'Failed to fetch',
  /Loading chunk \d+ failed/,
  'AbortError',
  'Non-Error promise rejection captured',
  // Expected article inline-image upload rejections: surfaced to the user
  // via toast at the source, but MDXEditor's internal batch handling
  // rethrows them into a promise nobody owns, so Sentry's globalHandlers
  // would report them as unhandled. Genuine upload failures are already
  // captured with full context through the Err.* factory pipeline.
  INLINE_MEDIA_UPLOAD_REJECTION_NAME,
  WEBASSEMBLY_MISSING_ERROR_PATTERN,
  ...BROWSER_INJECTED_ERROR_PATTERNS,
];

export const PUBKY_IDENTIFIER_KEYS = new Set([
  'author',
  'authorid',
  'followee',
  'follower',
  'mutee',
  'muter',
  'taggerid',
]);
