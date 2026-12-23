# Pubchi in Pubky App

Pubchi adds a personal assistant to Pubky App: questions with sources, feed proposals,
tag suggestions, and draft posts. The App owns the user's identity, approvals, and writes.
The separately deployed Pubchi service answers signed requests and returns proposals;
it does not receive the user's Pubky session, recovery phrase, or private key.
A request gets 45 seconds before the App reports a timeout.

This integration ports the Pubchi frontend from
[`BitcoinErrorLog/pubky-app` at `30b7763bf7c456d8523e8996f1804d68fabcc8a9`](https://github.com/BitcoinErrorLog/pubky-app/tree/30b7763bf7c456d8523e8996f1804d68fabcc8a9)
into official App `dev`. The initial port used `27891747ae0fc17b0b32b04b3ac3181480acfb3a`;
subsequent App changes are merged into the same integration branch.
It retains the current App's grant authentication, Shop integration, local-first data
paths, runtime configuration, and test conventions. The source fork's historical
Phase 0 proof documents describe earlier contracts and are not the operational guide
for this port. The architecture decision is [ADR 0032](adr/0032-pubchi-assisted-integration.md).

## Enablement and deployment

The feature ships disabled, with no default service URL in any environment.

| Runtime variable               | Default | Behavior                                                    |
| ------------------------------ | ------- | ----------------------------------------------------------- |
| `PUBKY_RUNTIME_PUBCHI_ENABLED` | `false` | Enables Pubchi settings, routes, and local feature state.   |
| `PUBKY_RUNTIME_PUBCHI_API_URL` | empty   | Enables assistant requests when the master flag is also on. |

Use the public runtime config getters, `getPubchiEnabled()` and `getPubchiApiUrl()`,
through `src/libs/pubchi/flags.ts`. With the flag off, feature entry points and
coordinators stay inactive. Turning it off does not erase an existing local database;
auth cleanup still removes the outgoing owner's local state.

For an explicitly enabled deployment, add the two values to its existing App runtime
configuration:

```dotenv
PUBKY_RUNTIME_PUBCHI_ENABLED=true
PUBKY_RUNTIME_PUBCHI_API_URL=https://pubchi.example.com
```

The deployed runtime parser requires HTTPS. The lenient development/test parser also
accepts HTTP on `localhost` or `127.0.0.1`. A local production build uses the deployed
parser and still needs all nine required App network values; see [environment
configuration](environment.md). Both Pubchi values are public. Model/provider secrets
belong to the separately configured service and must not be added to App runtime config.

Jeb reads mentions and publishes replies independently of this App release.
The Pubchi API can also be deployed and tested while the App feature is off.
Use [the official bot repository](https://github.com/pubky/pubky-ai-bot)
with the integration from [backend PR #6](https://github.com/pubky/pubky-ai-bot/pull/6).
Record the exact service revision used for acceptance. A merged PR alone
does not identify the running revision.

To enable Pubchi for users, deploy an App version that includes the integration
and configure both runtime variables above. On the service, list the exact browser
origin in `PUBCHI_ALLOWED_ORIGINS` for CORS. Include the API origin that the App signs
in `PUBCHI_AUDIENCE_ORIGINS`. Keep the request v2 signing fixtures in sync across
repositories. The example origin in those fixtures is for tests only.

The service must accept Social v1 profile and versionless post references in signed
requests and return Social v1 URIs in answers. The App records those URIs in receipts
for approved writes. For a post target, both sides hash the snapshot from the latest
decoded version using its stored kind, such as `note` or `article`. Tag IDs bind the
target and label. Bookmarks, mutes and saved feeds live under the owner's private
Social v1 tree and cannot serve as public graph evidence.

Before enabling the App, exercise the deployed service with a signed thread
summary and a profile tag suggestion. Check that the summary cites the selected
thread and the suggestion matches the selected profile. Approve a test tag,
then undo it and verify the receipt. Replay a signed request and confirm the
service rejects it. A successful health check alone cannot verify these flows.

The current feed builder requires `PUBCHI_FEED_PROPOSAL_V2=1` on the **service** as
well as the App's request-level `proposal_version: 2`. Without that service flag,
`/v1/feed` can return a v1 proposal, which this builder cannot use. For local HTTP service testing, the service additionally
requires `PUBCHI_ALLOW_LOOPBACK_AUDIENCE=1`.

| User action                         | Endpoint         | App handling                                                            |
| ----------------------------------- | ---------------- | ----------------------------------------------------------------------- |
| Ask, including contextual questions | `POST /v1/query` | Parse the answer/query result and show its sources and execution scope. |
| Build a feed                        | `POST /v1/feed`  | Validate the proposal and let the user review and apply it.             |
| App-open proactive suggestions      | `POST /v1/query` | Optional foreground request, once a day per account, with quiet hours.  |

The proactive path is disabled by default and runs while the App is open. It is not a
hosted scheduler. Quiet hours are hours on the clock of the device that asks. They are stored
as `ext.quiet_hours_local` in the public configuration, without a time zone, because a zone
would tell where the user lives. The contract still requires `proactive.quiet_hours_utc`: the
App writes its default there and reads it only when the local hours are missing. Unsupported purpose/endpoint pairs are rejected before a request.

## User flows and write approvals

The feature includes `/pubchi`, `/pubchi/brain`, and `/settings/pubchi`, a flyout from
App navigation, and contextual entry points in post/profile menus. The flyout's code is
fetched when it is first opened, not with every page. Settings cover creation or
enrollment, backup confirmation, preferences, model configuration, device delegations,
removal, and the brain context editor. There is no export, import, or guided move.

The brain editor saves the user's about text and instructions under the owner's
private `/priv/app.pubchi/v1/context.json`. Signed requests that write text for the
user (questions and feeds) include them. "Who tagged me?" and tag suggestions do not.
For questions the App adds one line to the instructions for each saved answer
preference that differs from the default (language, length, disagreement), because the
service does not read those fields itself. A question asked before this text has
loaded waits for it. The App reads it again when it is older than 15 seconds or when
another tab changed it, so a question does not carry deleted text. The App refuses to save a recovery phrase or key in either field.
Its check covers the service's rules and goes further: it also finds a phrase that is numbered
or joined with dashes or dots, a phrase in a language with accents, and a 64-digit hex key. The
service does not look for those yet.

Ordinary conversation turns are temporary browser-memory state, bounded to eight
turns. A follow-up sends at most 600 Unicode code points of each prior answer. The current answer remains visible in full. Operation
receipts are separate from conversation history.

Thread summaries keep the selected Social v1 URI outside the visible prompt.
The App includes it in the signed question for the thread planner. Tag suggestions
use the exact tag prompt and a separate signed post or profile target. A typed tag
question is sent as that prompt, and only with a selected post or profile or a post link in the text. Only
the user can approve an assisted write.

"What did I miss?" starts at a saved cursor and uses UTC timestamps. The App advances the
cursor only after a complete answer for the same owner, or when the user presses "Skip to
now". A catch-up question the user types starts where the service decides, such as 24
hours ago, so it never moves the cursor.

The service answers with the oldest events and marks the answer incomplete when more than
35 were waiting. For such a cut answer the panel also offers "Show newer", which asks
again from the creation time of the last post or reply it lists. That place is not saved.
It never passes the last item of a full list (15 posts or 10 replies), because the service
read later events that it does not list. An incomplete answer that was not cut offers
neither button.

The answer leaves three gaps that only the service can close. A cut answer does not say
whether a lookup failed too, so the card names both causes. Events have no time, and a post
from a clock that runs fast can still move the place too far when it is the last one
listed; a position from the service would remove that risk. Tags beyond the listed ten are
only counted in the text.

The configuration document also holds public graph context (on by default), public web
context (off by default), interests, excluded topics, and follower history. Settings does
not show them: nothing reads them yet. It does not show the daily suggestion limit either,
where only zero has an effect: it turns the daily catch-up off.

The App keeps fields it does not know in the configuration and in each of its groups, so a
newer version can add one without locking out tabs and devices that still run an older one.
The service is stricter and refuses an unknown field inside a group. A new setting therefore
goes into `ext` until the service accepts it. A save merges its changes into the stored
groups, so it does not undo what another device changed there.

New Synonym-hosted configurations use `kimi-k3.1-pro`. Existing configurations can
keep `kimi-k3`. Reverting a model change restores the owner's previous selection.

The current service accepts self-hosted OpenAI-compatible and Ollama model endpoints
only on its exact loopback hosts. A URL such as `http://localhost:11434` is resolved
from the **Pubchi service host**, not the user's browser or laptop. To use a locally
hosted model, run/configure a Pubchi service that can reach it on that host and point
the App at that service. Arbitrary remote model hosts, URL credentials, query strings,
and fragments are not supported by this backend's endpoint policy; provider secrets
stay in the service's configuration.

The available execution ceiling is **assisted**. The contracts can describe an
`autonomous` tier, but this port does not enable unattended publishing. Feed creation,
tag application, and draft publishing require an explicit user action. The App uses
its existing feed, tag, and post write paths, with Pubchi records tracking provenance
and outcomes. On **Read-only** the App shows proposals without their approval buttons,
and the application layer reads the saved level again before each approved write.
Undoing an earlier write stays available on every level.

Tag receipts store the SHA-256 digest of the exact Social v1 tag bytes on the homeserver.
Applying an existing tag leaves those bytes in place. Undo rereads the stored bytes
and checks the digest before each delete attempt, including retries. Older receipts
without this proof cannot Undo through Pubchi. Draft Undo requires the post ID
returned by that publishing operation and `publication_confirmed`; matching content
does not establish which post the operation created. It deletes the post together with
the tags that the same operation created. An unknown publication outcome
stays pending to avoid duplicate creation, and legacy records without publication
proof cannot delete a post through Pubchi. Users can inspect and manage the actual
post or tag through the App's ordinary controls.

## Authentication and custody

An existing session may lack access to `/pub/app.pubchi/v1/` and
`/priv/app.pubchi/v1/`. Pubchi requests an upgrade through
`AuthController.requestCapabilities(...)` and the App's existing signer approval
flow. It does not silently broaden ordinary sign-in grants. The flow preserves the
current grant until approval, requires the same identity, and uses the existing auth
generation fence to reject stale results. Assisted actions use the Social v1 grant
for the affected directory (public posts and tags, private feeds) and the Pubchi
namespace for their records. See [grant authentication](adr/0024-grant-authentication.md).

Bot identity creation and backup happen locally. The recovery phrase opens right after
creation and exists only in memory: a reload loses it for good, and so do ten minutes. If
the user leaves Settings while the Pubchi is still being created, the phrase waits in
memory for the rest of those ten minutes and opens when they return. Device
request signers are separate, non-extractable Ed25519 `CryptoKey`s in this browser's
IndexedDB. A published delegation binds a device signer to the owner; it expires within
seven days and can be revoked. A revoked browser stays revoked until the user sets it up
again in Settings, including when it was revoked from another device and when its key has
expired since. Removing a Pubchi deletes every permission, so when a new one is made on
another device, each other browser asks once to be set up. Expired permissions are not
listed.

Removing a Pubchi asks for confirmation, then deletes every file in both Pubchi folders
and this browser's records, with the binding and `bot.json` last. An interrupted removal
can be repeated. A tab removes, and changes the settings of, only the Pubchi it shows: when
another tab or device has replaced it, nothing changes and the page loads the new one.
Deleting the account or downloading its data covers these folders only
when the session has the Pubchi grant; the delete dialog says so when it does not.

Requests use a signed v2 envelope with audience, body digest, nonce, and expiry. These
device signatures authorize service requests, not arbitrary homeserver writes.

Losing browser storage loses its device signer; the user must establish a new one.
An old delegation can be deleted only with the matching owner's live session, so
failed or deferred revocations are retained for retry and also bounded by expiry.
Pubchi recovery phrases, keys, auth material, and private context must not enter
telemetry; the shared observability redaction policy covers custody fields and
mnemonic text.

## Durable local state

The isolated `pubchi` IndexedDB contains owner-scoped bindings, device keys, tag
application records, and draft post records. It is **durable local feature state**,
not part of the disposable App cache. An App `DB_VERSION` mismatch can recreate the
main cache without destroying an offline device key or an unfinished write receipt.
The database has its own version number, separate from `NEXT_PUBLIC_DB_VERSION`, and one
released version so far: 6, because development builds used the lower numbers. Later changes
must be additive and keep the rows.

Stored draft and tag answers are deleted 7 days after their last change, when the Pubchi is
opened or another answer is stored. One whose outcome is still unknown stays, and so does
one stored since the page was loaded, because it can still be on screen.

Durability is bounded by the user's account lifecycle. Logout and account replacement
clear the outgoing owner's records, local cursors, and proactive state; they must not
delete another account's rows or a newly adopted account's state. Delegation cleanup
is attempted while the outgoing session is still usable, with pending revocations
recorded before keys are removed. The signed-out record is stored first, so closing the
tab during that cleanup does not undo the sign-out. A routine main-cache reset is not a logout and must
preserve Pubchi state. Disabling the feature is also not a data deletion operation.

Homeserver records hold configuration, bindings, and browser permissions in the public
Pubchi folder, and the brain context, catch-up cursor, suggestions, provenance, and
receipts in the private one. See
[ADR 0032](adr/0032-pubchi-assisted-integration.md) for storage and layer boundaries.

## Scope and verification

The migration includes feature modules, current-contract fixtures, unit coverage, and
Pubchi VRT cases. It excludes the source fork's unrelated preview CI changes,
repository-wide lint/TypeScript exceptions, obsolete component snapshots, and local
proof artifacts. The separate [legal PR #188](https://github.com/BitcoinErrorLog/pubky-app/pull/188)
remains unmerged and is not incorporated by this integration. Pubchi Terms/Privacy
disclosures still need review before first-group enablement; provider training claims
must be supported by the selected provider's actual terms. VRT baselines are CI-owned;
source screenshots and locally generated baselines are not acceptance evidence for
this App revision.

Run the affected unit suites, lint, typecheck, the full unit suite, and a production
build for the combined change. Review the Pubchi visual cases through the existing
VRT workflow. Before enabling a deployment, exercise signer capability approval,
enrollment/backup, query/feed responses, approved tag and post writes, revert and
reconciliation, and logout/account switching across tabs against the chosen backend.
Record the service revision and the resulting receipt URIs during acceptance.

Follow-up work includes persisted chat/readable memory, export/import with a guided
move between homeservers, and follower-history snapshots with an honest completeness
indicator.
Keep the feature disabled until the service contract checks, aligned CORS/audience
origins, live acceptance, and required disclosures are complete.
