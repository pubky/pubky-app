import { visitKey } from './store.helpers';
import type { ScopeKey, Visit } from './store.types';

// The store holds what is served and nothing else: of the domain's groups, the scopes of the seed, its members and the
// users a visit names, each on the homeserver their records are read from (`held.ts`), and the leaf scopes a visit
// names. Visits are the store's, so every tab serves the same. Data
// enters for what is served (a scope sync reads members it has published, a request crawl follows its visit, saved
// files apply only members' runs), and a commit that ends a visit or replaces the members evicts every other stored
// scope, whatever brought it in: a member who left, a visit that ended, a crawl that raced the last such commit.

/** A visit not asked for again within this ends, in every tab. */
export const VISIT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * The visits that end at `now`: those older than `VISIT_MAX_AGE_MS`, and per kind those past its limit, least
 * recently asked first: of two asked for in the same millisecond, the one earlier in `visits` counts as later. A kind
 * with no limit ends by age alone.
 */
export function endedVisits(visits: readonly Visit[], limits: Readonly<Record<string, number>>, now: number): Visit[] {
  const ended: Visit[] = [];
  const byKind = new Map<string, Visit[]>();
  for (const visit of visits) {
    if (now - visit.at > VISIT_MAX_AGE_MS) ended.push(visit);
    else byKind.set(visit.kind, [...(byKind.get(visit.kind) ?? []), visit]);
  }
  for (const [kind, kept] of byKind) {
    const limit = limits[kind];
    if (limit !== undefined && kept.length > limit) ended.push(...kept.sort((a, b) => b.at - a.at).slice(limit));
  }
  return ended;
}

/**
 * The stored scopes nobody is served by, given the users served whole, the visits kept and the homeserver each user's
 * records are read from: a scope of the domain's groups on another one is read by nothing.
 */
export function unservedScopes(
  stored: readonly ScopeKey[],
  users: ReadonlySet<string>,
  visits: readonly Visit[],
  groups: ReadonlySet<string>,
  heldOn: ReadonlyMap<string, string>,
): ScopeKey[] {
  const visitedUsers = new Set(visits.flatMap(({ author, group }) => (group === null ? [author] : [])));
  const leaves = new Set(visits.flatMap((visit) => (visit.group === null ? [] : [visitKey(visit)])));
  return stored.filter(({ author, homeserver, group }) =>
    groups.has(group)
      ? (!users.has(author) && !visitedUsers.has(author)) || (heldOn.get(author) ?? homeserver) !== homeserver
      : !leaves.has(visitKey({ author, group })),
  );
}
