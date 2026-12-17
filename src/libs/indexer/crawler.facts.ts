import type { IndexEvent } from './runtime.log';

// What the crawler learns about homeservers and users as it goes, kept in memory for this session: the store keeps no
// read times. Requests only overwrite fixed slots here; events go out when a homeserver changes state.

/** Requests whose durations a homeserver's median is taken over. */
const DURATIONS = 32;

/**
 * A user whose lookup found nothing is asked again after this, doubling per miss up to `LOOKUP_AGAIN_MAX_MS`, the time a
 * found user is looked up again: a key with no packet can stay so for good. A refusal says nothing of the user and waits
 * for no more than the next sync.
 */
const LOOKUP_AGAIN_FIRST_MS = 60 * 1000;
const LOOKUP_AGAIN_MAX_MS = 6 * 60 * 60 * 1000;

export interface HomeserverFacts {
  homeserver: string;
  /** Users the running scope sync resolved to it, else the last one's. */
  users: number;
  /** When a request to it last answered (ms), this session. */
  lastReadAt: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
  /** When it last refused a request with a 429 (ms), this session: the crawl slows down on it. */
  lastRefusedAt: number | null;
  /** Median time of its last 32 answered requests, `null` before any. */
  medianMs: number | null;
  /** Not asked before this (ms), after failing; `null` while it is not backing off. */
  backoffUntil: number | null;
  /** `null` until it answered or failed this session. */
  answering: boolean | null;
}

/**
 * Why nothing of a user of the last scope sync could be read: `noPacket`, the resolvers hold no packet for them;
 * `lookupFailed`, the lookup failed; `lookupRefused`, the resolvers that might hold their packet refused to answer for
 * now; `homeserverFailing`, the homeserver they resolved to failed; `notOnHomeserver`, it answered but holds none of
 * the records an earlier homeserver of theirs served.
 */
export type MissingReason = 'noPacket' | 'lookupFailed' | 'lookupRefused' | 'homeserverFailing' | 'notOnHomeserver';

type LookupMiss = Exclude<MissingReason, 'homeserverFailing' | 'notOnHomeserver'>;

export interface MissingUser {
  user: string;
  reason: MissingReason;
  homeserver: string | null;
  /** The failed lookup's or homeserver's last error. */
  error: string | null;
  /** When they were last tried (ms). */
  triedAt: number;
  /**
   * When they are tried again (ms): their next lookup, or the end of their homeserver's backoff; `null` when the next
   * scope sync reads them.
   */
  retryAt: number | null;
  /**
   * The homeserver whose records of theirs still show, read there before their packet named `homeserver`, which has
   * not served one of them since; absent when none does.
   */
  previous?: string;
}

interface Fact {
  lastReadAt: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
  lastRefusedAt: number | null;
  durations: Float64Array;
  answered: number;
  /** The median as of `answered` answers: a status is built on every request, the durations change on fewer. */
  median: { answered: number; ms: number | null };
  backoffUntil: number | null;
  answering: boolean | null;
}

export type Facts = ReturnType<typeof createFacts>;

function median(fact: Fact): number | null {
  if (fact.median.answered === fact.answered) return fact.median.ms;
  const count = Math.min(fact.answered, DURATIONS);
  const sorted = fact.durations.slice(0, count).sort();
  const middle = count >> 1;
  const ms = count === 0 ? null : count % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  fact.median = { answered: fact.answered, ms };
  return ms;
}

export function createFacts(now: () => number, emit: (event: IndexEvent) => void) {
  const facts = new Map<string, Fact>();
  /** Users per homeserver of the scope sync running, `null` between syncs, and of the last one. */
  let sweep: Map<string, number> | null = null;
  let swept = new Map<string, number>();
  /** Per user, why their last lookup found nothing, when it was made and when they are asked again. */
  const lookups = new Map<
    string,
    { reason: LookupMiss; error: string | null; triedAt: number; retryAt: number | null }
  >();
  let missing = new Map<string, MissingUser>();

  const factOf = (homeserver: string): Fact => {
    let fact = facts.get(homeserver);
    if (fact === undefined) {
      fact = {
        lastReadAt: null,
        lastError: null,
        lastErrorAt: null,
        lastRefusedAt: null,
        durations: new Float64Array(DURATIONS),
        answered: 0,
        median: { answered: 0, ms: null },
        backoffUntil: null,
        answering: null,
      };
      facts.set(homeserver, fact);
    }
    return fact;
  };

  /**
   * Who of `users` nothing could be read of: unresolved, on a homeserver in `failed`, or on one that holds none of what
   * `heldOn` says is read from another.
   */
  function missingOf(
    users: Iterable<[user: string, homeserver: string | null]>,
    failed: ReadonlySet<string>,
    heldOn: ReadonlyMap<string, string>,
  ): MissingUser[] {
    const at = now();
    const out: MissingUser[] = [];
    for (const [user, homeserver] of users) {
      const held = heldOn.get(user) ?? homeserver;
      const previous = homeserver !== null && held !== null && held !== homeserver ? { previous: held } : {};
      if (homeserver === null) {
        const lookup = lookups.get(user);
        out.push({
          user,
          reason: lookup?.reason ?? 'noPacket',
          homeserver: null,
          error: lookup?.error ?? null,
          triedAt: lookup?.triedAt ?? at,
          retryAt: lookup?.retryAt ?? null,
        });
      } else if (failed.has(homeserver)) {
        const fact = facts.get(homeserver);
        const error = fact?.lastError ?? null;
        const retryAt = fact?.backoffUntil ?? null;
        out.push({ user, reason: 'homeserverFailing', homeserver, error, triedAt: at, retryAt, ...previous });
      } else if ('previous' in previous) {
        out.push({ user, reason: 'notOnHomeserver', homeserver, error: null, triedAt: at, retryAt: null, ...previous });
      }
    }
    return out;
  }

  return {
    answered(homeserver: string, ms: number): void {
      const fact = factOf(homeserver);
      fact.lastReadAt = now();
      fact.durations[fact.answered % DURATIONS] = ms;
      fact.answered += 1;
      fact.backoffUntil = null;
      if (fact.answering === true) return;
      emit({ kind: 'homeserver.ok', homeserver, recovered: fact.answering === false });
      fact.answering = true;
    },
    errored(homeserver: string, error: string): void {
      const fact = factOf(homeserver);
      fact.lastError = error;
      fact.lastErrorAt = now();
    },
    refused(homeserver: string): void {
      factOf(homeserver).lastRefusedAt = now();
    },
    /** Whether a request to the homeserver answered after `at` (ms). */
    answeredSince(homeserver: string, at: number): boolean {
      const read = facts.get(homeserver)?.lastReadAt ?? null;
      return read !== null && read > at;
    },
    /** The homeserver failed an operation, or is skipped while it backs off until `retryAt`. */
    failed(homeserver: string, retryAt: number | null): void {
      const fact = factOf(homeserver);
      fact.backoffUntil = retryAt;
      if (fact.answering === false) return;
      fact.answering = false;
      emit({ kind: 'homeserver.failed', homeserver, error: fact.lastError ?? 'backing off', retryAt });
    },
    /** The user's lookup found nothing: they are asked again after twice the wait before, a minute the first time. */
    lookupMissed(user: string, reason: LookupMiss, error: string | null): void {
      const at = now();
      if (reason === 'lookupRefused') {
        lookups.set(user, { reason, error, triedAt: at, retryAt: null });
        return;
      }
      const before = lookups.get(user);
      const waited = before === undefined || before.retryAt === null ? 0 : before.retryAt - before.triedAt;
      const wait = Math.min(Math.max(LOOKUP_AGAIN_FIRST_MS, waited * 2), LOOKUP_AGAIN_MAX_MS);
      lookups.set(user, { reason, error, triedAt: at, retryAt: at + wait });
    },
    /** Whether the user may be looked up now: never missed, refused, or their wait is over. */
    lookupDue(user: string): boolean {
      return (lookups.get(user)?.retryAt ?? 0) <= now();
    },
    /** Whether the user's last lookup found no packet or failed; a refusal says nothing of the user. */
    lookupMissedLast(user: string): boolean {
      const lookup = lookups.get(user);
      return lookup !== undefined && lookup.reason !== 'lookupRefused';
    },
    lookupFound(user: string): void {
      lookups.delete(user);
    },
    sweepStarted(): void {
      sweep = new Map();
    },
    resolvedTo(homeserver: string, users: number): void {
      sweep?.set(homeserver, (sweep.get(homeserver) ?? 0) + users);
    },
    /**
     * The scope sync ended: `users` are all it reached, each with their homeserver; `failed` the homeservers it could
     * not read; `heldOn` where each one's records are read from.
     */
    sweepEnded(
      users: Iterable<[string, string | null]>,
      failed: ReadonlySet<string>,
      heldOn: ReadonlyMap<string, string>,
    ): void {
      if (sweep !== null) swept = sweep;
      sweep = null;
      missing = new Map(missingOf(users, failed, heldOn).map((entry) => [entry.user, entry]));
    },
    /** These users were read again on their own: they leave the missing list, or stay with the new reason. */
    retried(
      users: Iterable<[string, string | null]>,
      failed: ReadonlySet<string>,
      heldOn: ReadonlyMap<string, string>,
    ): void {
      const entries = [...users];
      for (const [user] of entries) missing.delete(user);
      for (const entry of missingOf(entries, failed, heldOn)) missing.set(entry.user, entry);
    },
    missing: (): MissingUser[] => [...missing.values()],
    /** The reader before this tab's missing list, and the waits of the lookups it made, which this tab keeps. */
    adoptMissing(users: readonly MissingUser[]): void {
      missing = new Map(users.map((entry) => [entry.user, { ...entry }]));
      for (const { user, reason, error, triedAt, retryAt } of users) {
        if (reason === 'homeserverFailing' || reason === 'notOnHomeserver') continue;
        const own = lookups.get(user);
        if (own === undefined || own.triedAt < triedAt) lookups.set(user, { reason, error, triedAt, retryAt });
      }
    },
    adoptHomeservers(heard: readonly HomeserverFacts[]): void {
      const newer = (a: number | null, b: number | null) => (a === null ? b : b === null || a >= b ? a : b);
      for (const theirs of heard) {
        const fact = factOf(theirs.homeserver);
        const ownLast = newer(fact.lastReadAt, fact.lastErrorAt);
        const theirLast = newer(theirs.lastReadAt, theirs.lastErrorAt);
        // Whose word on the homeserver is the later one: theirs, unless this tab heard from it since.
        if (theirLast !== null && (ownLast === null || theirLast > ownLast)) {
          fact.backoffUntil = theirs.backoffUntil;
          fact.answering = theirs.answering;
        }
        fact.lastReadAt = newer(fact.lastReadAt, theirs.lastReadAt);
        if (theirs.lastErrorAt !== null && (fact.lastErrorAt === null || theirs.lastErrorAt > fact.lastErrorAt)) {
          fact.lastError = theirs.lastError;
          fact.lastErrorAt = theirs.lastErrorAt;
        }
        fact.lastRefusedAt = newer(fact.lastRefusedAt, theirs.lastRefusedAt);
        // Their median stands for their answers until this tab's own come in.
        if (fact.answered === 0 && theirs.medianMs !== null) {
          fact.durations[0] = theirs.medianMs;
          fact.answered = 1;
        }
        if (!swept.has(theirs.homeserver)) swept.set(theirs.homeserver, theirs.users);
      }
    },
    homeservers(): HomeserverFacts[] {
      const names = new Set([...facts.keys(), ...swept.keys(), ...(sweep?.keys() ?? [])]);
      return [...names]
        .map((homeserver): HomeserverFacts => {
          const fact = facts.get(homeserver);
          return {
            homeserver,
            users: sweep?.get(homeserver) ?? swept.get(homeserver) ?? 0,
            lastReadAt: fact?.lastReadAt ?? null,
            lastError: fact?.lastError ?? null,
            lastErrorAt: fact?.lastErrorAt ?? null,
            lastRefusedAt: fact?.lastRefusedAt ?? null,
            medianMs: fact === undefined ? null : median(fact),
            backoffUntil: fact?.backoffUntil ?? null,
            answering: fact?.answering ?? null,
          };
        })
        .sort((a, b) => b.users - a.users || (a.homeserver < b.homeserver ? -1 : a.homeserver > b.homeserver ? 1 : 0));
    },
  };
}
