/**
 * The capability string the homeserver and signers accept: `<scope>:<actions>` entries joined by commas.
 * A TypeScript port of pubky-common's parser, so both platforms validate without loading the wasm SDK.
 */
export type CapabilityAction = 'r' | 'w' | 'e' | 'rw' | 're' | 'we' | 'rwe';
export type CapabilityScope = `/${string}`;
export type CapabilityEntry = `${CapabilityScope}:${CapabilityAction}`;
type CapabilitiesTail = `,${CapabilityEntry}${string}`;
export type Capabilities = '' | CapabilityEntry | `${CapabilityEntry}${CapabilitiesTail}`;

interface Capability {
  scope: string;
  actions: string;
}

const ACTION_ORDER = 'rwe';
const MAX_SEGMENT_BYTES = 255;
const MAX_PATH_BYTES = 972;
const utf8 = new TextEncoder();

function isCanonicalScope(scope: string): boolean {
  if (scope.includes(':') || scope.includes(',') || !scope.startsWith('/')) return false;
  if (utf8.encode(scope).length > MAX_PATH_BYTES) return false;
  if (scope === '/') return true;
  const segments = scope.slice(1).split('/');
  const valid = segments.every((segment, index) => {
    if (segment === '') return index === segments.length - 1;
    return (
      segment !== '.' &&
      segment !== '..' &&
      utf8.encode(segment).length <= MAX_SEGMENT_BYTES &&
      !/\p{Cc}/u.test(segment) &&
      !segment.includes('\\')
    );
  });
  return valid && !/\p{White_Space}$/u.test(scope);
}

function sortActions(actions: Iterable<string>): string {
  return [...new Set(actions)].sort((a, b) => ACTION_ORDER.indexOf(a) - ACTION_ORDER.indexOf(b)).join('');
}

function parseEntry(entry: string): Capability | null {
  const separator = entry.indexOf(':');
  if (separator < 0) return null;
  const scope = entry.slice(0, separator);
  const actions = entry.slice(separator + 1);
  if (actions === '' || [...actions].some((action) => !ACTION_ORDER.includes(action))) return null;
  return isCanonicalScope(scope) ? { scope, actions: sortActions(actions) } : null;
}

const coversScope = (outer: string, inner: string) =>
  outer === inner || (outer.endsWith('/') && inner.startsWith(outer));

const covers = (outer: Capability, inner: Capability) =>
  coversScope(outer.scope, inner.scope) && [...inner.actions].every((action) => outer.actions.includes(action));

/**
 * The normalized form of `input`: actions in `rwe` order, one entry per scope, entries another entry covers
 * dropped. `null` when any entry is malformed.
 */
export function normalizeCapabilities(input: string): Capabilities | null {
  if (input === '') return '';
  const merged: Capability[] = [];
  for (const entry of input.split(',')) {
    const capability = parseEntry(entry);
    if (!capability) return null;
    const existing = merged.find(({ scope }) => scope === capability.scope);
    if (existing) existing.actions = sortActions(existing.actions + capability.actions);
    else merged.push(capability);
  }
  let kept: Capability[] = [];
  for (const capability of merged) {
    if (kept.some((existing) => covers(existing, capability))) continue;
    kept = [...kept.filter((existing) => !covers(capability, existing)), capability];
  }
  return kept.map(({ scope, actions }) => `${scope}:${actions}`).join(',') as Capabilities;
}
