import { type ComponentType, useEffect, useState } from 'react';
import { beforeAll } from 'vitest';

type Loader = () => Promise<unknown>;

interface DynamicOptions {
  loading?: ComponentType;
}

const pending = new Set<Promise<void>>();

/** As `next/dynamic` reads a loader's answer: a module's default export, or the component a `.then()` picked. */
function toComponent(loaded: unknown): ComponentType {
  const loadedModule = loaded as { default?: ComponentType };
  return loadedModule.default ?? (loaded as ComponentType);
}

function dynamic(loader: Loader, options?: DynamicOptions) {
  let Loaded: ComponentType | null = null;
  const load = loader().then((loaded) => {
    Loaded = toComponent(loaded);
  });
  pending.add(load);
  return function Dynamic(props: Record<string, unknown>) {
    const [, setLoaded] = useState(false);
    // Declared after the file's `beforeAll` (a module imported inside a test): shown once it has loaded.
    useEffect(() => {
      if (!Loaded) void load.then(() => setLoaded(true));
    }, []);
    if (Loaded) return <Loaded {...props} />;
    return options?.loading ? <options.loading /> : null;
  };
}

/** Importing a whole split tree can take longer than the default hook timeout on a loaded runner. */
const PRELOAD_TIMEOUT_MS = 60_000;

// Every split declared while the test file was imported, and the splits those declare, before its first test.
beforeAll(async () => {
  while (pending.size > 0) {
    const loads = Array.from(pending);
    pending.clear();
    await Promise.all(loads);
  }
}, PRELOAD_TIMEOUT_MS);

/**
 * `next/dynamic` for a unit test that renders through a code split: each loader starts when `dynamic()` is
 * called (as the module declaring it is imported) and is awaited before the file's first test, so the split
 * component renders at once, as it did when it was imported statically. The split is a bundling concern; the
 * assertions keep reading what the component shows.
 *
 * `vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);`
 */
export const nextDynamicMock = { default: dynamic };
