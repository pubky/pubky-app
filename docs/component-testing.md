# Component Testing

Rules and patterns for unit tests of UI components. Unit tests assert behaviour and prop contracts; visual appearance is covered by VRT — see `docs/visual-regression-testing.md`. Tests of the real pinned SDKs at the service boundary are in `docs/contract-testing.md`.

Snapshot tests (`toMatchSnapshot`, `toMatchInlineSnapshot`, `.snap` files) were removed in favour of VRT and must not come back. They pinned markup rather than behaviour, broke on every unrelated class change, and duplicated what VRT already captures.

## File Naming

Each UI component should have a corresponding test file in the same directory.
Example: `Button.tsx` → `Button.test.tsx`

## Testing translations

The unit setup in `src/config/test.ts` supplies real en-US messages and formatting through mocked `next-intl` hooks. A normal English rendering test needs no provider. To exercise another language, call `vi.unmock('next-intl')` at the top level of the test file and render the component inside `NextIntlClientProvider` with the target locale, catalog, and time zone. Test interpolated names and interactive rich-text links in their rendered context.

## Unit Test Structure

### Sanity Tests

Add at least one sanity test to confirm UI renders with expected elements and attributes:

```typescript
it('renders with default props', () => {
  render(<Button>Default Button</Button>);
  const button = screen.getByRole('button');
  expect(button).toBeInTheDocument();
  expect(button).toHaveAttribute('data-slot', 'button');
});
```

### Functional Tests

Test interactive behavior like click handlers and hover states:

```typescript
it('handles click events', () => {
  const handleClick = vi.fn();
  render(<Button onClick={handleClick}>Click me</Button>);
  fireEvent.click(screen.getByRole('button'));
  expect(handleClick).toHaveBeenCalledTimes(1);
});

it('uses the default button hover fill', () => {
  render(<Button variant="default">Hover Button</Button>);
  const button = screen.getByRole('button');
  expect(button).toHaveClass('hover:!bg-brand/32');
});
```

### Variant and Prop Mapping

For atoms and other primitives where props map to elements or classes, assert the mapping directly: `as="h2"` renders an `h2`, `variant="destructive"` sets `data-variant`, `size="lg"` applies its size class. Prefer `data-*` attributes and roles over class names where the component exposes them; assert a class only when it is the contract (a CVA variant, a passthrough `className`). Cover the default variant as well as the named ones. Do not rely on VRT alone for these contracts — a variant that only appears off-screen is never captured.

### Mobile Layout Branches

When an organism or template switches markup on `useIsMobile` (for example a `Sheet` instead of a `Popover`) and the test needs the mobile branch, use `setMobileViewport()` / `resetViewport()` from `@/test-utils/viewport` in `beforeEach` / `afterEach`. If the file mocks `useIsMobile`, also set the mock to return `true` in the mobile `beforeEach` — resizing the window alone has no effect on a stubbed hook. If the file mocks `useFeedLayoutResolution`, set `isPhoneViewport: true` alongside `setMobileViewport()`.

Responsive behaviour that is CSS-only (`lg:hidden`, `sm:flex-row`) produces identical markup at both widths; leave it to VRT.

## Test Optimization

- Unit tests should focus on functional behaviour, prop contracts, and logic
- Visual appearance (layout, spacing, colours) belongs in VRT, not unit tests
- A test must be able to fail: avoid `toBeDefined()` on imports, `not.toThrow()` around a render, or a `querySelector` with a catch-all selector

## Mocking Rules

### Default: Use Real Implementations

Always prefer real implementations from concrete `@/libs/*` files for pure functions and business logic:

```typescript
import { formatPublicKey, truncateString } from '@/libs/utils/utils';
// No mocking needed for pure functions
```

### When to Mock

Mock only for:

1. **External API calls** — prevent actual network requests
2. **File system operations** — avoid touching the file system
3. **Database connections** — avoid actual DB connections in component tests
4. **Time/Randomness** — use `vi.useFakeTimers()` for deterministic tests
5. **Error conditions** — simulate error scenarios

### Selective Mocking

```typescript
vi.mock('@/libs/logger/logger', async () => {
  const actual = await vi.importActual<typeof import('@/libs/logger/logger')>('@/libs/logger/logger');
  return {
    ...actual,
    Logger: { ...actual.Logger, error: vi.fn() },
  };
});
```

### Typed Mocks: No `as unknown as T` or `as any`

ESLint bans both `as any` and `as unknown as T` in every `*.test.{ts,tsx}` file (via `no-restricted-syntax` in `eslint.config.mjs`). Both patterns silently switch off TypeScript on the mock and let a bad shape sail through for the lifetime of the test.

Route every cast in a test through a named helper from `src/test-utils` instead. See `src/test-utils/README.md` for the full list, but in short:

| Situation                                                            | Helper                                                                 |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Partial Zustand store double                                         | `mockAuthStore({...})`, `mockHomeStore({...})`, etc.                   |
| Partial React synthetic event                                        | `mockKeyboardEvent({...})`, `mockDragEvent({...})`, etc.               |
| Partial `@synonymdev/pubky` `Session` / `Keypair`                    | `mockSession({...})` / `mockKeypair({...})`                            |
| Partial `fetch` `Response`                                           | `mockResponse({...})`                                                  |
| Deliberately invalid input to exercise a runtime guard               | `asInvalid<T>(value)`                                                  |
| Opaque external SDK type with no constructor and no dedicated helper | `asOpaque<T>(value)`                                                   |
| Mobile viewport for layout-branch unit tests                         | `setMobileViewport()` / `resetViewport()` from `@/test-utils/viewport` |

Each helper takes a `Partial<T>` (or a named `T` type parameter) and buries the cast in one place, so the shape of the argument you pass is still type-checked and every remaining escape hatch is greppable.

```typescript
// Before — silently disables the type check on AuthStore and the keyboard event
import type { AuthStore } from '@/stores/auth/auth.types';

const authStore = {
  currentUserPubky: 'abc',
  signIn: vi.fn(),
} as unknown as AuthStore;

const event = { key: 'Enter', preventDefault: vi.fn() } as any;

// After — the helpers type-check the partials and add sensible defaults
import { mockKeyboardEvent } from '@/test-utils/react-events';
import { mockAuthStore } from '@/test-utils/stores';

const authStore = mockAuthStore({
  currentUserPubky: 'abc',
  signIn: vi.fn(),
});

const event = mockKeyboardEvent({ key: 'Enter' });
```

A single-step widening cast like `value as unknown` or `[] as unknown[]` (inside a `vi.hoisted` placeholder, for instance) is still allowed — it widens the type without bypassing any read-side check, so it's not an escape hatch. The rule only fires on the `unknown as T` second hop and on `as any`.

### Icon Components: Always Real

Stock Lucide icons imported from `lucide-react` and custom SVG icons from `@/icons` (`src/libs/icons/icons.tsx`) should **always** use real implementations in tests—do not `vi.mock('lucide-react')` or `vi.mock('@/icons')` to stub icons. This ensures visual regression tests detect icon changes and unit tests can assert on real SVG output when needed.

`DynamicLucideIcon` is also real, but resolves its icon chunk **asynchronously**: a first render shows an empty size-preserving svg (`<svg class="lucide">` with no children), and the resolved paths appear after the dynamic import settles. Before asserting on paths, either await resolution (`waitFor` on `svg.childElementCount > 0` — avoid `querySelector('svg *')`, jsdom's selector engine misses svg descendants) or warm the icon with `requestLucideIcon(name)` from `@/libs/lucide/lucideIcons` and wait until `getLucideIconState(name)?.status === 'loaded'`. Note the icon cache is **module-level and persists across tests within a file** — a loading-state assertion needs an icon name no earlier test in the file has loaded.

Application import conventions (where to import icons, URL helpers, and what not to do) are documented in **`docs/components.md`** — _Icons (Lucide and custom)_.

### Radix UI Components: Always Real

Radix UI components (`Dialog`, `Sheet`, `DropdownMenu`, `Popover`, `Tooltip`, `Accordion`) should **never** be mocked. This ensures:

- Tests validate actual behavior and context requirements
- Portal rendering works correctly
- Accessibility attributes are properly applied

## Deterministic Time Testing

Components displaying relative time (e.g., "2 hours ago") must use fake timers:

```typescript
describe('PostTimestamp', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('displays relative time correctly', () => {
    const twoHoursAgo = new Date('2024-01-01T10:00:00Z');
    render(<PostTimestamp createdAt={twoHoursAgo} />);
    expect(screen.getByText('2 hours ago')).toBeInTheDocument();
  });
});
```

## Running Tests

```bash
npm test                             # All unit tests
npm test -- ComponentName.test.tsx   # Specific component
npm run test:vrt                     # Visual regression tests
```

## Testing Workflow

1. Run tests after creating new test files
2. Assert critical props, variants, and interactions in unit tests
3. Add or update VRT coverage when a visual surface changes — see `docs/visual-regression-testing.md`; baselines are CI-owned, never commit local captures
4. Verify all tests pass before committing

## Complete Example

```typescript
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Button } from './Button';

describe('Button', () => {
  it('renders with default props', () => {
    render(<Button>Default Button</Button>);
    const button = screen.getByRole('button');
    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute('data-slot', 'button');
  });

  it('handles click events', () => {
    const handleClick = vi.fn();
    render(<Button onClick={handleClick}>Click me</Button>);
    fireEvent.click(screen.getByRole('button'));
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('applies the secondary variant', () => {
    render(<Button variant="secondary">Secondary</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('data-variant', 'secondary');
  });
});
```
