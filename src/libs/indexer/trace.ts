// Temporary e2e trace: the console warnings land in cypress.log of a failed spec.
let last = 0;
let lagTimer: ReturnType<typeof setInterval> | null = null;

export function trace(what: string, detail?: unknown): void {
  const now = Date.now();
  console.warn(
    `[idx] +${last === 0 ? 0 : now - last}ms ${what}${detail === undefined ? '' : ` ${JSON.stringify(detail)}`}`,
  );
  last = now;
}

export function watchLag(): void {
  if (lagTimer !== null || typeof setInterval !== 'function') return;
  let expected = Date.now() + 250;
  lagTimer = setInterval(() => {
    const lag = Date.now() - expected;
    if (lag > 400) trace('main thread lag', lag);
    expected = Date.now() + 250;
  }, 250);
}
