# Component Development

Rules and patterns for developing UI components. Based on atomic design with Shadcn UI.

## Core Principles

### 1. Shadcn First

**ALWAYS check if Shadcn has an equivalent before creating custom components.**

```bash
npx shadcn@latest add [component] --yes
```

Then adapt to project structure. Don't recreate from scratch.

### 2. Figma Parity

**100% visual match with Figma designs** — no approximations.

- Use exact sizes, colors, spacing from Figma
- Verify using screenshots or MCP Figma tools
- Test all states (hover, focus, disabled, active)
- For icon and circular nav buttons, read active vs inactive styling (background, border, shadow) from the Shadcn `Button` variants (`Selected` vs `Default`), not from the parent frame or another surface's pattern

Main Figma project: [shadcn_ui-PUBKY](https://www.figma.com/design/01ZvjSPZnKTNmaEWz0yJsq/shadcn_ui-PUBKY)

### 3. Atomic Design

```
atoms/     → Basic components (Button, Input, Avatar, Badge)
molecules/ → Atom combinations (InputField, SearchBar, PostCard)
organisms/ → Complex features (PostFeed, UserProfile, Forms)
templates/ → Page layouts
```

## File Structure

```
src/components/atoms/Button/
├── Button.tsx           # Main component
├── Button.test.tsx      # Unit tests
└── Button.types.ts      # Type definitions
```

Do not add `index.ts` / `index.tsx` under `src/components` whose sole job is re-exporting from child folders. Component folders expose their symbols directly from concrete files (for example `Button/Button.tsx`, not `Button/index.ts` that only re-exports).

### Config and app routes

- **Config:** import from `@/config/<topic>` (concrete modules under `src/config/`, such as `@/config/nexus`, `@/config/posts`). Do not introduce an aggregate `src/config/index.ts` that re-exports the whole tree.
- **Routes:** import route constants and helpers from `@/app/routes` (implemented in `src/app/routes.ts`). Use named imports; use `import type` when you only need types from a colocated `*.types.ts` file. Never hardcode a path string in a component; add or use a builder (`getProfileRoute`, `getCollectionRoute`, …).
- **App shell and public documents:** The public landing page (`/`) and documents (`isPublicDocumentRoute`:
  `/terms-of-use`, `/privacy-policy`, `/copyright`) render their header and content in the server HTML without opening
  IndexedDB. On a direct visit to `/`, the browser checks for a saved account before painting the landing actions.
  A returning member or a signed-out visitor owed the migration explanation sees the loading spinner while the guarded shell loads. Guests can read the landing page
  with JavaScript disabled. Saved accounts and cross-tab sign-in use the same `DatabaseProvider` → `RouteGuardProvider` as app routes.
  A signed-out visitor's pending credential cleanup runs alongside the landing page so its completion preserves an
  active Passport sign-in. The landing offers Passport once the saved auth state has hydrated. A click opens the popup
  immediately and shows “Opening Passport…” while the app prepares the database and requests a grant.
  A timed-out preflight releases the popup and button immediately. Leaving the page before the grant starts abandons
  the attempt so a later sign-in keeps ownership. Other app routes mount the guarded shell with the coordinators,
  Fab, guest banner and sign-in dialog. The public documents stay outside that shell and show members only the logo.
  Browser-only presentation on those documents waits for hydration so the first client render matches the server.
- **Active nav state:** a nav item that links to a default child route (footer Settings → `SETTINGS_ROUTES.ACCOUNT`) but must stay active on sibling routes (`/settings/notifications`) needs active detection on the parent prefix (`activePrefix: APP_ROUTES.SETTINGS`, see `MobileFooter`), not only `href` or `pathname.startsWith(href + '/')`.

`MobileFooter` always disables prefetch for Search. With Next.js 16.3.6, any `/search` prefetch from the footer after a
search with query params has rendered can loop on metadata requests, including after navigating to Home or opening a
post modal. Optimistic route prediction omits the parallel `@post/[...catchAll]` parameter from the cache key
([#2755](https://github.com/pubky/pubky-app/issues/2755), [reproduction and upgrade checks](search-prefetch-loop.md)).
Already-active Home also skips prefetch because its click only scrolls to the top via `handleFeedNavClick`; active
Search keeps that behavior and preserves its query. Other destinations retain Next's default prefetch behavior,
including Settings and Collections when their parent prefix is active on a different child route. Verify with a
production build; automatic prefetching is disabled in development.

#### Explore mode (unauthenticated browsing)

Guests can open routes that do not require a session:

| Kind           | Paths                                                                                                                | `@/app/routes` helper  | `usePublicRoute()` flag |
| -------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------- |
| Core explore   | `/home`, `/hot`, `/search`, `/collections`                                                                           | `isCoreExploreRoute`   | `isCoreExploreRoute`    |
| Dynamic public | `/post/[userId]/[postId]`, `/profile/[pubky]`, `/invite/[code]`, `/collections/[userId]/[postId]`, `/resource?uri=…` | `isDynamicPublicRoute` | `isDynamicPublicRoute`  |
| Either         | —                                                                                                                    | `isPublicExploreRoute` | `isPublicExploreRoute`  |

- **Route guard:** `EXPLORE_ROUTES` is included in `UNAUTHENTICATED_ROUTES`; dynamic public paths are allowed via `isDynamicPublicRoute()` in `RouteGuardProvider`. A logout hides the page behind the guard's spinner, public pages included, because `AuthController.logout` clears the session before its remote cleanup; when it ends with the tab signed out, the guard opens `/logout` itself instead of redirecting to `/`, and keeps the page hidden until the route changes (#3368). `/logout` and `/migration` stay visible because they run the logout themselves, and `/shop` keeps its frame, which learns of the logout through the bridge.
- **Migration gate (ADR-0026):** `AuthStatus.NEEDS_SOCIAL_MIGRATION` (`restoreStatus` `social-migration`) maps to `NEEDS_SOCIAL_MIGRATION_ROUTES`: only `/migration` (`AUTH_ROUTES.MIGRATION`), `/logout` and the legal pages render, and `RouteGuardProvider` redirects every other path there before its public-route early returns, the dynamic public pages and `/shop/*` included; while an account this browser never saw migrated restores without a session (the gate not decided yet), it renders only those routes too, except on a retry out of `temporary-error`, which keeps the pages the failure already showed. `UNAUTHENTICATED_ROUTES` also allows `/migration` for the signed-out explanation, and while that explanation is still owed (the gate's tab-scoped `sessionStorage` notice is pending) `RouteGuardProvider` sends a settled signed-out tab there with `router.replace` from every route but `SOCIAL_MIGRATION_SIGNED_OUT_ROUTES` (the gate's routes and `/sign-in`), ahead of the public-route early returns, because the cut-over worker reloads a tab to its creation URL (ADR-0026 amendment of 2026-11-13); the explanation's Sign in and Homepage and the header logo clear the notice for a signed-out tab, and the guard drops a stale one once the tab is signed in. The Header shows only the logo there, so no account chrome or own-profile query mounts; `CoordinatorsManager` starts no coordinator while the status holds. The screen is `templates/Auth/SocialMigration` over `organisms/SocialMigrationProgress` and the Shadcn `Progress` atom (`@/atoms/Progress/Progress`, indeterminate without a value); a first run shows a neutral "Checking your account" until the engine lists something to copy, and the bar measures the copy pass alone (`done/total`, indeterminate outside it); `useBeforeUnloadGuard` (`@/hooks/useBeforeUnloadGuard/useBeforeUnloadGuard`) holds the tab while a run is in flight.
- **UI chrome:** use `usePublicRoute()` for layout (e.g. explore header, mobile footer on `/home`). `isPublicRoute` on the hook result is a **legacy alias** for `isDynamicPublicRoute` only—it is `false` on `/home` even though the page is browsable.
- **Account identity in the UI:** Header, mobile header, mobile footer and composers use `selectDisplayUserPubky` from `@/stores/auth/auth.selectors`. Keep the saved identity visible while restoring; show guest chrome after `reauth-required` or `temporary-error`, preserving the stored identity and draft. Also show guest chrome while `restoreStatus` is `idle` and there is neither a session nor a session reference to restore (the former in-browser key step stored a generated pubky before sign-up), matching `useAuthStatus`. This selector only controls display; action guards still require a ready session. Surfaces that must stay for a member whose restore failed gate on `hasAccountState` from the same module instead: it is false only while `restoreStatus` is `idle` with neither a session nor a session reference. `useCurrentUserProfile` and `useDefaultHomeReach` read the pubky through `selectAccountUserPubky` (null for that visitor). The two backup surfaces (`AlertBackup`, the `/logout` backup prompt) use `useHasBackupAccount` (`@/hooks/useHasBackupAccount/useHasBackupAccount`), which also stays true while `hasSignupAttemptForSecretState` (`@/stores/onboarding/onboarding.selectors`) reports a recorded sign-up for the stored secret: that key may already own a homeserver account the auth store holds no session for.
- **Auth-gated actions:** use `useRequireAuth().requireAuth()` for post, reply, follow, filters, etc. Streams for guests should use `REACH.ALL` (see `useStreamIdFromFilters`, `useHotStreamId`).

## Component Template

```tsx
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/libs/utils/utils';

const buttonVariants = cva('inline-flex items-center justify-center rounded-md text-sm font-medium', {
  variants: {
    variant: {
      default: 'bg-primary text-primary-foreground hover:bg-primary/90',
      secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
      outline: 'border border-input bg-background hover:bg-accent',
      ghost: 'hover:bg-accent hover:text-accent-foreground',
    },
    size: {
      default: 'h-10 px-4 py-2',
      sm: 'h-8 px-3 text-xs',
      lg: 'h-12 px-6',
      icon: 'h-10 w-10',
    },
  },
  defaultVariants: {
    variant: 'default',
    size: 'default',
  },
});

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, ...props }, ref) => (
  <button ref={ref} className={cn(buttonVariants({ variant, size, className }))} {...props} />
));
Button.displayName = 'Button';

export { Button, buttonVariants };
```

## Imports and Exports

```tsx
// CORRECT
import { cn } from '@/libs/utils/utils';
import { Button } from '@/atoms/Button/Button';
import { PostHeader } from '@/organisms/PostHeader/PostHeader';

// WRONG
import { cn } from 'src/lib/utils';
import { cn } from '../../libs/utils';
// Do not import components through folder indexes or aggregate modules.
```

Use the component namespace aliases from `tsconfig.json` for non-local component imports:

- `@/atoms/*`
- `@/molecules/*`
- `@/organisms/*`
- `@/templates/*`

Import from the file that defines the symbol, not from a folder, tier, or aggregate module. For sibling components in the same atomic tier or feature subtree, prefer local relative imports.

```tsx
// Same component folder
import type { ButtonProps } from './Button.types';

// Sibling molecule
import { ProgressSteps } from '../ProgressSteps/ProgressSteps';

// Cross-tier or app-level consumer
import { AvatarWithFallback } from '@/organisms/AvatarWithFallback/AvatarWithFallback';
```

Route files that only render a template can re-export the template directly:

```tsx
export { Home as default } from '@/templates/Feed/Home/Home';
```

## Icons (Lucide and custom)

Icons are split on purpose: **stock Lucide** ships from the `lucide-react` package; **app-owned SVGs** (brands, bespoke marks, non-Lucide shapes) live in a single module behind the **`@/icons`** path alias (`src/libs/icons/icons.tsx`); **data-driven Lucide icons** (an icon _name_ stored on a record, e.g. a custom feed's icon) render through the `DynamicLucideIcon` atom.

### Stock Lucide icons

```tsx
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
```

Use named imports from `lucide-react` only.

### Data-driven Lucide icons (`DynamicLucideIcon`)

When the icon is chosen at runtime from data (a kebab-case Lucide name like `"folder-heart"` stored on a feed), a static named import is impossible. Render it with the **`DynamicLucideIcon`** atom (`@/atoms/DynamicLucideIcon/DynamicLucideIcon`):

```tsx
<DynamicLucideIcon name={feed.icon} className="size-5" />
```

Icon state lives in a module-level store in **`@/libs/lucide/lucideIcons`** (`subscribeToLucideIcons`, `getLucideIconState`, `requestLucideIcon`, `preloadLucideIcons`), read through `useSyncExternalStore`. The full Lucide catalog (`lucide-react/dynamic.js`, ~136KB raw) and the picker's alias/tag metadata are lazily-loaded chunks — nothing icon-related ships in the initial bundle; sync callers can only normalize a name's shape (`toLucideIconName`, which lowercases so an icon another client stored as `Activity` still resolves), and the store answers unknown names once the catalog is resident. Once an icon has resolved anywhere in the session it renders synchronously everywhere, a loaded icon carries the same `lucide-<name>` class as a static import, and a failed chunk heals every mounted instance when any retry succeeds. While a valid name is still loading, the atom renders an empty size-preserving svg — never a wrong icon; the `fallback` prop (default `Activity`) covers missing, unknown, and failed names. Call `preloadLucideIcons(names)` when the icon names become known (e.g. when feed data lands) so mounts hit the cache. Never use this path for static UI icons — those stay named imports.

The icon picker takes a different route on purpose: it loads **all** canonical icon nodes in a single lazy chunk (`lucideIcons.nodes.ts`) instead of one chunk per cell, because it renders ~2000 of them and the per-icon path would cost ~2000 requests. Feed tabs keep the per-icon path — they render a handful of icons and must not pull the whole set.

Three files under `@/libs/lucide` are generated from the installed `lucide-react` and must be regenerated after a lucide upgrade:

| File                     | Contents                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `lucideIcons.nodes.ts`   | every canonical icon's node, for the picker's single-chunk load                                              |
| `lucideIcons.aliases.ts` | deprecated alias → canonical name, so the grid hides duplicate glyphs and search still finds old names       |
| `lucideIcons.tags.ts`    | search synonyms pruned from `lucide-static`'s `tags.json`, hyphenated to match the picker's normalized query |

Regenerate all three from the installed packages, never by hand:

- Load every `dynamicIconImports` entry from `lucide-react/dynamic.js`. An entry whose module's `__iconData.name` equals its key is canonical: its `__iconData.node` goes into `LUCIDE_ICON_NODES`, in catalog order. Every other entry is a deprecated alias: key → `__iconData.name` goes into `LUCIDE_DEPRECATED_ALIAS_TO_CANONICAL`, sorted by key.
- Take `tags.json` from `lucide-static` at exactly the installed `lucide-react` version (`npm pack lucide-static@<version>`). Keep canonical names only and drop a tag equal to its icon's name. Tags keep their spaces; the picker hyphenates them at load.
- Run Prettier on the three files.

`lucideIcons.test.ts` compares the nodes and aliases with the installed package, so a lucide bump without regeneration fails the unit suite.

### Custom / brand icons

```tsx
import { MarkdownMark, UsersRound2 } from '@/icons';
```

The `@/icons` alias is defined in `tsconfig.json` and points at `src/libs/icons/icons.tsx`. Add new custom components there; keep them out of generic libs utility modules.

### URL → icon / label helpers

Helpers such as **`getIconFromUrl`** and **`getLabelFromUrl`** live in **`@/libs/utils/urlToIcon`** (`src/libs/utils/urlToIcon.ts`). They return Lucide component types or labels for link previews — import them from `@/libs/utils/urlToIcon`, not from `@/icons`.

### Tests

Component tests must use **real** `lucide-react` and `@/icons` implementations (no `vi.mock('lucide-react')` / `vi.mock('@/icons')` for icons). See `docs/component-testing.md` — _Icon components: Always Real_.

## Article composer

Article mode in `PostInput` is tabbed. The `Tabs` atom (Radix, underline style) hosts the row rendered by the
`ArticleComposerTabs` molecule: **Content** (the rich-text editor), **Header** (the cover slot in
`PostInputAttachments`) and **Preview**; below `lg` the title gets a **Title** tab of its own, and the tabs are
icon-only. Content, Title and Header panels stay mounted while another tab shows (`forceMount` +
`data-[state=inactive]:hidden`): the editor imports its markdown once and the title field is uncontrolled, so
unmounting either would lose what the user typed since the last debounce. Tags and the action bar sit under every
tab; the author's avatar lives in the action bar. The browser fullscreen toggle (`useFullscreen`, document-level
because Radix portals render on `body`) sits in the action bar of an inline composer; the new and edit dialogs pass
`hideFullscreenToggle` and show `DialogFullscreenToggle` in their header, left of the close button.

**Preview** is `ArticleComposerPreview`, which renders the draft through the published path (`PostText` with
`articleMedia`): the body goes through `serializeArticleBody`, and the resulting `attachment:{n}` slots are fed
`[cover?, ...inline]` local entries built from the composer session (object URLs for this session's uploads, CDN
URLs for files kept from the published article). It is never a second renderer, and its links are inert.

## Article inline media

`PostText` renders an article body's `![alt](src)` nodes through `ArticleInlineMedia` whenever the surface passes `articleMedia` (the article detail page and unlocked content; feed previews pass nothing and strip them). `ArticleInlineMedia` routes by the resolved kind: images to `ArticleInlineImage`, videos and audio to the `Video` / `Audio` atoms, PDFs to a file card. The kind comes from file metadata, not the markdown (`docs/data-patterns.md`, _Article Inline Media_).

Everything these render sits inside a markdown `<p>`, so it is phrasing content only: `span`, `img`, `video`, `audio`, `a` — never `div`, `Container` or `Typography`'s default `<p>`. External sources use `preload="none"`; media elements have no referrer policy.

## Toasts

Stack: atom [`Toast`](src/components/atoms/Toast/Toast.tsx) + [`Toast.variants.ts`](src/components/atoms/Toast/Toast.variants.ts) + [`Toast.icons.tsx`](src/components/atoms/Toast/Toast.icons.tsx), molecule [`Toaster`](src/components/molecules/Toaster/Toaster.tsx), public API [`toast()`](src/components/molecules/Toaster/toast.ts). `<Toaster />` is mounted in the app layout.

`toast()` from `@/molecules/Toaster/toast` is the **only** public producer API. The state store (`toast.store.ts`), the state hook (`useToastState.ts`), and the Radix renderer atoms in `@/atoms/Toast/*` are private to the Toaster module — an ESLint `no-restricted-imports` rule blocks application code from importing them.

### Variants (`ToastVariant`)

Icons are **not** stock Lucide — they are bespoke filled shapes with knocked-out glyphs in `Toast.icons.tsx`, wired via `TOAST_ICONS` in `Toast.variants.ts` (same semantics as check / alert / info, different source and silhouette).

| Variant   | Use for                                         | Icon (`TOAST_ICONS`) |
| --------- | ----------------------------------------------- | -------------------- |
| `default` | Success, confirmation, neutral completion       | `ToastSuccessIcon`   |
| `error`   | Failures, validation errors, caught exceptions  | `ToastErrorIcon`     |
| `warning` | Caution, rate limits, recoverable problems      | `ToastWarningIcon`   |
| `info`    | Informational feedback (e.g. copy-to-clipboard) | `ToastInfoIcon`      |

Colors and per-variant styling live in `Toast.variants.ts` (`toastVariants`, `toastIconVariants`, `toastActionVariants`). Update tokens there — toasts cannot be styled ad hoc; the public API exposes no styling props.

### Calling `toast()`

```tsx
import { useTranslations } from 'next-intl';
import { toast } from '@/molecules/Toaster/toast';

// In the component or hook that reports the result:
const t = useTranslations('usePost');

// Success uses the default variant. An error without a title uses the translated default.
toast({ title: t('postPublished') });
toast({ variant: 'error', description: t('postFailed') });

// The Toaster renders the action and dismisses the toast before calling onClick.
toast({ title: t('reposted'), action: { label: t('undo'), altText: t('undo'), onClick: () => undoRepost() } });
```

- `ToastOptions` requires at least one of `title` / `description` (both `string`), and exposes only app concepts: `variant`, `dismissButton`, `action`, `persistent`. Radix lifecycle, duration, open-state, and styling props are not part of the public API.
- **`variant: 'error'`** for errors — not `className: 'destructive …'`, and **no** `showErrorToast` / `showSuccessToast` wrapper helpers.
- **`dismissButton: true`** when the toast should show an OK action (brand-styled on default toasts, muted otherwise, via `toastActionVariants`).
- **`action`** is a plain descriptor `{ label, altText, onClick }` — never a component. The Toaster owns action rendering and styling, and dismisses the toast before invoking `onClick`. The producing dialog or menu has usually unmounted by then, so an `onClick` that mutates waits with `useRequireAuth`'s `outlivesOwner` (ADR-0024), as the repost Undo does.
- **`toast()` returns a `ToastHandle`** with `dismiss()` for dismissing that toast programmatically.
- **`persistent: true`** keeps a toast open until its action, the dismiss button, or a swipe removes it (no auto-dismiss), and it does not count toward the toast limit, so later transient toasts stack next to it instead of evicting it. Reserve it for state the user must resolve, such as the "Update available" toast in `useServiceWorkerUpdate`; normal feedback stays transient.

### Copy is static

Translate toast titles, descriptions, and action labels through the catalog at the component or hook that produces the toast. When someone copies a public Pubky key, pass `{ kind: 'pubky' }` to `useCopyToClipboard`. The success toast shows the key exactly as copied below its title, without an OK button. Other clipboard confirmations keep the value out of the toast.

Never interpolate user-entered text into them — feed names, tag labels, display names, file names, or anything else a user typed. Toasts are narrow and user text is unbounded: a long feed name turns a one-line confirmation into a wrapped block (and, before the title learned to break long words, was clipped at the edge — see [#2419](https://github.com/pubky/pubky-app/issues/2419)). Say what happened generically instead:

```tsx
// ❌ user-defined value — overflows the toast
toast({ title: `Feed created: ${feed.name}` });
toast({ title: `Tag added: ${label}` });
toast({ description: `${file.name} exceeds the 20MB limit.` });

// ✅ static, still informative
const feed = useTranslations('useCustomFeedForm');
toast({ title: feed('feedCreated') });
toast({ variant: 'error', description: feed('couldNotCreateFeedTryAgain') });
```

Short bounded values are fine to interpolate: build-time config constants (for example `ARTICLE_ATTACHMENT_MAX_FILES` or a size label derived from `IMAGE_MAX_RAW_SIZE`), and small numbers such as counts or retry delays. Map errors to translated product messages in the UI.

### Tests

Mock `@/molecules/Toaster/toast` in unit tests (`vi.mock('@/molecules/Toaster/toast', () => ({ toast: ... }))`); assert `variant: 'error'` (or other variant) instead of `title: 'Error'`. The Toaster module's own tests render the real `<Toaster />` and trigger notifications through the real `toast()`.

## Forms

Build forms with `react-hook-form` + `zod` (via `@hookform/resolvers/zod`). Canonical example: `src/hooks/useCreateCollection/useCreateCollection.ts` with its sibling `useCreateCollection.types.ts`.

- **The hook owns the form.** Form components never call `commit*` controllers directly: wrap the mutation in a hook named `use{Action}Form` or `use{Verb}{Entity}` that returns `{ form, submit, reset, ... }`.
- **`submit()` returns `Promise<boolean>`** so the caller decides what to do on success. A form hook may instead return the created entity id as `Promise<string | null>` when the caller needs to navigate to it (`useCreateCollection`).
- **Schema, types and defaults live in the sibling `*.types.ts`**: the zod schema, a `*_FORM_FIELDS` map, the inferred type and the default values.
- **Fields render `Controller`**, using the `ControlledInputField` / `ControlledTextareaField` molecules where applicable.
- **Non-text inputs** (file pickers, rich text, cover images) live in their own dedicated hooks (for example `useCoverImagePicker`) that the form hook composes.
- **Validation messages** supplied by a form schema must match entries in `messages/en-US.json` under `Validation`. Add the same key to each locale and use `useLocalizedForm(schema, options)` so field errors use the active language after a language change. Keep deployment configuration diagnostics out of the UI catalogs.
- **Zod v4**: use `z.url()`, not the deprecated `z.string().url()`.
- **On failure**, map the `AppError` to `toast({ variant: 'error', ... })`. Do not add a `Logger.error` of your own: `Err.*` factories already log and capture the failure (ADR-0015).

## Design System Integration

### Colors

```tsx
// Use design tokens
<div className="bg-primary text-primary-foreground" />
<div className="bg-muted text-muted-foreground" />

// Don't hardcode
<div style={{ backgroundColor: '#ffffff' }} />
<div className="bg-[#1a1a1a]" />
```

### Sizing

```tsx
// Follow Figma scale
<Avatar className="h-10 w-10" />  // 40px
<Avatar className="h-8 w-8" />    // 32px

// No arbitrary sizes
<Avatar className="h-[37px] w-[37px]" />

// Allowed: a viewport fraction or a calc() with no named utility
<div className="max-h-[75dvh]" />
<div className="max-h-[calc(100dvh-2rem)]" />
```

An arbitrary value is fine only when the scale cannot express it: a viewport fraction with no named utility (`max-h-[75dvh]`; the full viewport is `h-dvh`, `max-h-screen`, `max-w-screen`), a `calc()` over the viewport or a CSS variable (`max-h-[calc(100dvh-2rem)]` in the `Dialog` atom), or a CSS variable set by a library (`translate-x-[var(--radix-toast-swipe-move-x)]`). Fixed lengths and colours always come from the scale and the tokens.

### Network embed looks (the one exception)

A social post of X, Mastodon, Bluesky or Instagram is drawn as that network's own embed draws it (owner decision), so its colours, type sizes and font are the network's fixed brand values, not app tokens. They live in one place, the "Network embed looks" block of `src/app/globals.css`: `.post-look` holds the embeds' type steps and widths as CSS variables (`--post-text-base`, `--post-max-width`), and each network's class (`.post-look-x`, `.post-look-mastodon`, `.post-look-bluesky`, `.post-look-instagram`, with `.light` variants where its embed has one) gives the app's colour tokens that network's values plus its own `--post-link`, `--post-brand` and the like. `ResourcePostLooks` sets the two classes on a look's root and uses only token utilities inside it (`bg-background`, `text-muted-foreground`, `text-(--post-link)`, `text-(length:--post-text-base)`, `max-w-(--post-max-width)`) and scale steps; the two container widths where an embed changes its layout are the theme's `--container-post-narrow` and `--container-post-tiny` (`@max-post-narrow:`). No hex colour and no bracketed length stays in the component, which its test checks. Nothing else may add a fixed colour or size this way: a new network look adds its class to that block, anything else uses the tokens and the scale. Each look has a desktop and a mobile VRT case (`src/test/vrt/components/ResourcePostLooks.vrt.test.tsx`), so a change to that block or to a look shows as a baseline diff.

### Light and dark themes

The dark theme is the `:root` token set in `src/app/globals.css`; the light theme overrides the same tokens under `.light`. next-themes (`ThemeProvider`) puts `dark` or `light` on `<html>` from the Settings choice (Auto resolves `prefers-color-scheme` to one of them). Prefer tokens over per-theme classes: a token such as `bg-card` or `text-brand-foreground` is already right in both themes.

Light mode is for signed-in members only, chosen in Settings → Appearance (no header toggle). `ThemeProvider` forces dark on the landing, sign-in, logout and onboarding pages and whenever no one is signed in, so signed-out-only surfaces need no `light:` styles. Forcing leaves the stored `pubky-theme` alone; sign-out (`AuthController.logout`) removes it, so the next account starts on the default. Read the theme on screen as `forcedTheme ?? resolvedTheme`.

When a surface really differs per theme, use the `light:` and `dark:` variants declared with `@custom-variant` in `globals.css`. Both follow the class on `<html>`, not the OS setting. Do not write the arbitrary `[.light_&]:` form.

```tsx
// Per-theme exception
<Image src="/images/logo-pubky-ring.svg" alt="Pubky Ring" className="light:invert" />

// Same colour in both themes: say it once
<div className="bg-white" /> // QR plate, not `bg-foreground light:bg-white`

// Text and icons on solid brand fills share the same foreground token
<Button variant="brand" />
<div className="bg-brand text-brand-foreground" />
```

The document sets no `color-scheme` (`enableColorScheme={false}`, none in `globals.css`). If it did, the browser would paint an opaque backdrop behind iframes whose page uses a different scheme, and transparent embeds such as Shop would turn into a white box.

### Spacing

Page-level headers and content share the 1200px container token and `CONTENT_GUTTER_CLASS`
from `@/config/layoutClasses`: 16px side padding below `lg`, 24px from `lg`, and no
internal side padding from `xl` (1280px), where the centered container supplies the
outer space. Apply the gutter once to the width-constrained shell, including auth,
onboarding, edit profile, and landing sections. Header spacing does not depend on
the route or authentication state. Full-width section backgrounds stay outside this shell.

```tsx
// Use Tailwind spacing scale
<div className="p-4 gap-2 space-y-4" />

// No arbitrary spacing
<div className="p-[13px]" />
```

## Ref Forwarding

```tsx
// CORRECT — Forward refs
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>((props, ref) => <button ref={ref} {...props} />);

// WRONG — Missing forwardRef
const Button = (props: ButtonProps) => <button {...props} />;
```

## Figma Integration Workflow

### Available MCP Tools

- `get_metadata` — Component structure and metadata
- `get_design_context` — Generate UI code from Figma nodes
- `get_screenshot` — Visual comparison screenshots
- `get_variable_defs` — Design tokens and variables

### Workflow

1. Get metadata to understand component structure
2. Extract code for initial implementation
3. Compare screenshots for visual parity
4. Extract design tokens for consistent styling

## Migration Checklist

When migrating/creating a component:

- [ ] Shadcn equivalent checked
- [ ] Figma design analyzed
- [ ] Shadcn installed if available
- [ ] Placed at correct atomic level
- [ ] Utilities from concrete `@/libs/*` files (e.g. `cn` from `@/libs/utils/utils`); **icons** from `lucide-react` or `@/icons` per [Icons (Lucide and custom)](#icons-lucide-and-custom)
- [ ] Component imports point at concrete files (e.g. `@/atoms/Button/Button`), not aggregate folder indexes or re-export-only paths
- [ ] All Figma variants implemented
- [ ] CVA used for variant management
- [ ] Unit tests created — see `docs/component-testing.md`; VRT updated when a visual surface changed
- [ ] Build passes (`npm run build`)
- [ ] Visual verification in browser

## Quick Checklist

When creating/modifying components:

- [ ] Shadcn checked first?
- [ ] File structure follows pattern?
- [ ] Using concrete `@/atoms/*`, `@/molecules/*`, `@/organisms/*`, or `@/templates/*` imports?
- [ ] Design tokens (not hardcoded colors)?
- [ ] Figma sizing/spacing matched?
- [ ] Unit tests created, and VRT updated if a visual surface changed?
- [ ] No re-export-only `index.ts` / `index.tsx` added under `src/components`?
- [ ] Build passes?
