import { scopeId } from './store.helpers';
import type { IndexStore, ScopeKey } from './store.types';

/** A user's newest packet's homeserver, and the one their records are read from (`heldOnOf`). */
export interface Held {
  homeserver: string;
  heldOn: string;
}

/**
 * The homeserver a user's records are read from: the one their newest packet names once a scope of theirs is stored
 * there, else the one a scope of theirs was last written on. A homeserver that serves no record of a user proves
 * nothing of them, so a move to one, empty or failing, leaves what the one before served standing until it serves one.
 */
export function heldOnOf(homeserver: string, stored: ReadonlyArray<{ homeserver: string; stamp: number }>): string {
  let last: { homeserver: string; stamp: number } | null = null;
  for (const scope of stored) {
    if (scope.homeserver === homeserver) return homeserver;
    if (last === null || scope.stamp > last.stamp) last = scope;
  }
  return last?.homeserver ?? homeserver;
}

/** Each of the users ever resolved, with where their records are read from; a user never resolved is left out. */
export async function readHeld<D>(store: IndexStore<D>, users: Iterable<string>): Promise<Map<string, Held>> {
  const resolved = await store.readUserHomeservers([...new Set(users)]);
  const own = new Map<string, ScopeKey[]>();
  if (resolved.size > 0) {
    for (const scope of await store.listScopes()) {
      if (resolved.has(scope.author)) own.set(scope.author, [...(own.get(scope.author) ?? []), scope]);
    }
  }
  // Only a user with nothing stored on the homeserver their packet names needs the stamps of the others.
  const away = [...own].flatMap(([user, scopes]) =>
    scopes.some(({ homeserver }) => homeserver === resolved.get(user)?.homeserver) ? [] : scopes,
  );
  const stamps =
    away.length === 0 ? new Map<string, number>() : (await store.exportScopes(away, { runs: false })).stamps;
  const held = new Map<string, Held>();
  for (const [user, { homeserver }] of resolved) {
    const stored = (own.get(user) ?? []).map((scope) => ({
      homeserver: scope.homeserver,
      stamp: stamps.get(scopeId(scope)) ?? 0,
    }));
    held.set(user, { homeserver, heldOn: heldOnOf(homeserver, stored) });
  }
  return held;
}
