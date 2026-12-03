# Documentation

Single source of truth for all project standards, conventions, and architectural decisions. `AGENTS.md` in the repo root is the entry point for AI coding agents and for humans in a hurry; it indexes this folder and never restates it.

## Quick Reference

| Working on...                                                                                                                         | Read these docs                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Anything                                                                                                                              | `../AGENTS.md`, `development-workflow.md`                                         |
| `src/core/`                                                                                                                           | `architecture.md`, `local-first.md`, `error-handling.md`, `data-patterns.md`      |
| `src/hooks/`                                                                                                                          | `local-first.md`, `data-patterns.md`                                              |
| `src/components/`                                                                                                                     | `components.md`, `skeleton-architecture.md`, `z-index.md`, `component-testing.md` |
| `src/libs/env/`, `src/libs/runtime-config/`                                                                                           | `environment.md`                                                                  |
| Observability (Sentry, Pulse)                                                                                                         | `sentry.md`                                                                       |
| PWA: `src/sw.ts`, `public/manifest.json`, `src/libs/pwa/`, `src/hooks/use{ServiceWorkerUpdate,NetworkStatus,AppBadge,InstallPrompt}*` | `pwa.md`                                                                          |
| Lock posts                                                                                                                            | `locks.md`                                                                        |
| The social data model (`pubky-social-specs`), the migration gate, the rollout                                                         | `migrations/social-v1.md`, `adr/0026`, `adr/0027`, `adr/0028`                     |
| Writing tests                                                                                                                         | `component-testing.md`, `contract-testing.md`, `visual-regression-testing.md`     |
| Making commits, branches, PRs                                                                                                         | `commit-message.md`                                                               |
| Cutting a release                                                                                                                     | `release.md`                                                                      |
| Cutting a hotfix                                                                                                                      | `hotfix.md`                                                                       |
| Architectural decisions                                                                                                               | `adr-guidelines.md`, `adr/`                                                       |

## Documentation Files

| File                                | Description                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `development-workflow.md`           | How to approach a change, patterns to reuse, verification ladder, code quality, failure modes, definition of done  |
| `architecture.md`                   | Core layered architecture, dependency rules, anti-patterns, high-risk areas, ADR index                             |
| `local-first.md`                    | Local-first writes, controller naming, `useLocalFirstQuery` reads and their pitfalls, deferred stream invalidation |
| `data-patterns.md`                  | Composite IDs, streams, TTL, pipes normalization, Dexie tables and schema changes                                  |
| `error-handling.md`                 | Error conventions using AppError and Err.\* factories                                                              |
| `components.md`                     | Component patterns, Shadcn, atomic design, Figma, icon imports, toasts, forms                                      |
| `component-testing.md`              | Unit test rules for UI components                                                                                  |
| `contract-testing.md`               | Contract tests: the real pinned SDK against faked HTTP, coverage, fixtures, staying aligned with upstream          |
| `visual-regression-testing.md`      | VRT tests, determinism, CI-owned baselines                                                                         |
| `skeleton-architecture.md`          | Skeleton loader placement, naming, and testing patterns                                                            |
| `z-index.md`                        | Z-index layering conventions                                                                                       |
| `sentry.md`                         | What Sentry and Pulse capture, capture rule, drop rules, the Pulse consent gate, privacy scrubbing, source maps    |
| `environment.md`                    | Build-time `Env` and runtime `PUBKY_RUNTIME_*` configuration                                                       |
| `pwa.md`                            | Service worker scope, update flow, offline fallback, precache allow-list, manifest, install banner, local testing  |
| `offline-bundle.md`                 | The static export served from `127.0.0.1`: building it, the launcher, what it contacts, what does not work         |
| `saved-index-format.md`             | The local index's saved copy in `/priv`, version 6: folder, file fields, merging rules, a checked example          |
| `commit-message.md`                 | Conventional commit format, branch naming, pull request conventions                                                |
| `release.md`                        | Cutting a production release from `dev` onto `master`                                                              |
| `hotfix.md`                         | Cutting a production patch without taking `dev` HEAD (see `release.md` for shared steps)                           |
| `locks.md`                          | Frontend reader for lock posts — payment-gated content (creator side: ADR 0022)                                    |
| `locks/locks-local-stack/README.md` | Running pubky-app against a local Locks + Paykit stack: images, Bitkit approvals, payments, databases              |
| `locks/creator-flow.md`             | Locks creator flow screen by screen: setup dialog states, publishing, own-post reading, test scenarios A/B/E-3/F/G |
| `locks/reader-flow.md`              | Locks reader flow screen by screen: Pay to Unlock modal states, lock card states, Unlocked tab, scenarios C/D/E    |
| `adr-guidelines.md`                 | When and how to write ADRs                                                                                         |

### Migrations

| File                                      | Description                                                                                                                                                                                                    |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `migrations/2305-i18n-conflict-guide.md`  | Resolving branch conflicts against the i18n removal (delete after the open-PR wave clears)                                                                                                                     |
| `migrations/2600-grant-auth-and-locks.md` | Grant-only authentication and the Locks integration: behaviour, SDK contract, release checks                                                                                                                   |
| `migrations/social-v1.md`                 | The `pubky-social-specs` 1.x port: behaviour, decisions, the migration gate, Nexus `/v1`, compliance gate and dev-sync, rollout order and release checklist, QA matrix, local stack, reductions and follow-ups |

## Architecture Decision Records

Stored in `adr/`. See `architecture.md` for the full index.

## AI Coding Agents

The repo is set up so that Claude Code, Codex and Cursor all read the same instructions, and so that no rule is written twice:

| Layer                | Files                                                                         | Role                                                                                                    |
| -------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Entry point          | `../AGENTS.md` (Codex and Cursor read it natively; `../CLAUDE.md` imports it) | Commands, hard rules, doc index, verification, definition of done                                       |
| Conventions          | this folder                                                                   | Canonical long-form rules                                                                               |
| Path-scoped adapters | `../.cursor/rules/*.mdc`, `../.claude/rules/*.md`                             | Load when a file under the glob is read or edited; body only points at the matching doc                 |
| Skills               | `../.agents/skills/<name>/` (symlinked from `../.claude/skills/`)             | On-demand procedures: `pubky-code-review`, `pubky-staging-invite`, `sentry-nextjs-sdk`                  |
| PR review            | `../.greptile/config.json`, `../.greptile/files.json`                         | Greptile rules and the docs it reads per path (it does not read `AGENTS.md` or the adapters on its own) |
| Permissions          | `../.claude/settings.json`                                                    | Claude Code permission allowlist for the verification commands                                          |
| Dev server           | `../.claude/launch.json`                                                      | Claude Code launch config: `npm run dev` on port 3000, `autoPort` picks a free port on conflict         |

The Cursor commit rule (`../.cursor/rules/commit-message.mdc`) is agent-requested rather than path-scoped and intentionally has no Claude twin: Claude Code has no agent-requested rule type, and `../AGENTS.md` already points commits, branches and PRs at `commit-message.md`.

Claude rules name their doc in plain text and never `@`-import it. Claude Code expands an import in a rule file when the session starts, whatever the rule's `paths:`, so importing would load every adapter's doc (about 170 KB) into every session. With a plain-text pointer, the rule appears when a matching file is read and the agent reads the doc then. Cursor rules keep their `@docs/…` reference.

When a convention changes: update the doc here (plus an ADR when the rule is architectural), then `AGENTS.md` if the one-line summary changed, then `.greptile/config.json` if Greptile should enforce it. The adapters only point at docs, so they rarely need a change beyond a new glob.

## Keeping Documentation Updated

When making significant changes to:

- **Core architecture**: Update `architecture.md` + create ADR
- **Local-first reads/writes or TTL**: Update `local-first.md`, `data-patterns.md`
- **Component patterns** (layout, Shadcn, icon imports, toasts, forms): Update `components.md`
- **Skeleton loaders**: Update `skeleton-architecture.md`
- **Error handling**: Update `error-handling.md`
- **Testing patterns**: Update `component-testing.md`, `contract-testing.md`, `visual-regression-testing.md`
- **Environment or runtime variables**: Update `environment.md`
- **Observability**: Update `sentry.md`
- **Service worker, manifest or installed-app behaviour**: Update `pwa.md`
- **Commit, branch or PR conventions**: Update `commit-message.md`
- **Release process**: Update `release.md`
- **Hotfix process**: Update `hotfix.md`
- **Agent workflow, verification, definition of done**: Update `development-workflow.md` and the summary in `AGENTS.md`
