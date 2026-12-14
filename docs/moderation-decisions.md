# Moderation decisions (statements of reasons)

EU Digital Services Act Art. 17 gives a user a statement of reasons for every restriction of their content or account. The moderation service (`pubky/pubky-moderation`, `checkstep-response-service`) records one decision per restriction. The app shows each to the user it concerns, with an appeal link, on the notifications page.

The wire format, the authentication and the fields are specified in the moderation service's `checkstep-response-service/docs/decisions-api.md`. This page covers the app's side.

## Flow

```
useModerationDecisions → ModerationDecisionController.fetchDecisions → ModerationDecisionApplication
  → ModerationDecisionService → HomeserverService.createCustomPop → fetch GET {origin}/v1/decisions
```

- `PUBKY_RUNTIME_MODERATION_DECISIONS_URL` (`moderationDecisionsUrl`, see [environment](environment.md)) names the service. Unset, nothing is requested and nothing is shown. Production deploys require `https://` (`http://` is permitted only for loopback hosts in non-production environments).
- The request carries `Authorization: Pubky-Pop grant=<JWS>, pop=<JWS>`. `HomeserverService.createCustomPop` signs `{ "aud": "pubky-moderation", "method": "GET", "path": "/v1/decisions" }` with the signed-in grant session (`session.grant.createCustomPop`), fenced to the requested `pubky` and auth `generation` (both before and after signing) so an account switch or logout never misattributes a proof. `ModerationDecisionService` verifies compact-JWS syntax (three non-empty base64url segments) before constructing the `Authorization` header. The proof names the user through the root-signed grant, so it works for a Pubky Ring sign-in, where the app never holds the user's key. A cookie session has no grant and reads nothing. The service accepts a grant only from a `client_id` it lists (`getAuthClientId()`: `pubky.app`, `staging.pubky.app`).
- The app reads the newest page (`GET /v1/decisions`, up to 100 statements; `next_cursor` pagination is not yet followed in the UI).
- Statements are optional: every failure (no service, no matching grant, signing failure, an outage, a rejected proof, an odd body) is the value `unavailable`, logged by HTTP status or error name only and never reported to Sentry or Pulse. `ModerationDecisionService` and `HomeserverService.createCustomPop` follow `ClientRegionService` (see [error handling](error-handling.md#non-reporting-availability-probes)).
- A statement the build cannot read (an unknown restriction, an oversized field, a field that fails validation) is kept as a `null` entry, and `ModerationDecisionCard` shows it with the appeal route instead of dropping it.
- `useModerationDecisionStore` is memory only, keyed by `forPubky`, and cleared via `ModerationDecisionController.reset()` on sign-out, account switch, and session replacement (`AuthController.logout`, `cleanupLocalState`, `syncSessionFromStorage`, `completeAuthenticatedSession`), invalidating any in-flight reads. A read is reused for a minute (`MODERATION_DECISION_FRESH_MS`); a failed refresh keeps what was already shown.

## What the card shows

`ModerationDecisionCard` gives every Art. 17(3) element: what was done (`restriction`), where and for how long, when, why and the ground (`ground`, `groundReference`, `explanation`), the facts and whether it followed a report, how automated means were involved, and how to contest it. The appeal is an email to `report@synonym.to` (the Terms' Complaint Procedure) with `Appeal <reference>` as the subject, plus the out-of-court and court options. The card UI copy lives in the `ModerationDecision` next-intl namespace across all six catalogs and matches Pubky Market's card so users get one consistent notice. For `content_visibility_restricted`, a target URI that `parseUri` (`pubky-social-specs`) classifies as a public social v1 post (`kind === 'post' && root === 'public'`, versionless reference or version path) links to `/post/{owner}/{id}`. The restriction lines say only what moderation did: a removal deletes the post or profile record from our homeserver, and files attached to it may still be served on pubky.app (see [pubky-moderation#116](https://github.com/pubky/pubky-moderation/issues/116)); a tag restricts visibility and deletes nothing. A restriction that removes more, such as a Nexus takedown, needs its own restriction kind and card copy.

Not covered here: the report dialog elements of DSA Art. 16, a separate screen for an account the homeserver disabled (a disabled account can still sign in and get a fresh grant, so it can fetch its statements), cursor pagination past 100 statements, and reversing a decision an appeal upholds.
