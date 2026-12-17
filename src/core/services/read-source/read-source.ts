import { getIndexerSources, READ_SOURCE_CACHE_KEY, READ_SOURCE_CHOICE_PREFIX } from '@/config/nexus';
import { db } from '@/database/franky/franky';
import { Logger } from '@/libs/logger/logger';
import type { IndexerSource } from '@/libs/runtime-config/runtime-config.schema';
import { HotTagsModel } from '@/models/hot/hot';
import type { Pubky } from '@/models/models.types';
import { NotificationModel } from '@/models/notification/notification';
import { PostTtlModel } from '@/models/post/ttl/postTtl';
import { PostStreamModel } from '@/models/stream/post/tables/postStream';
import { UnreadPostStreamModel } from '@/models/stream/post/tables/postStream.unread';
import { TagStreamModel } from '@/models/stream/tag/tagStream';
import { UserStreamModel } from '@/models/stream/user/userStream';
import { UserStreamTypes } from '@/models/stream/user/userStream.types';
import { UserTtlModel } from '@/models/user/ttl/userTtl';
import { nexusHealth } from '@/services/nexus/nexus.health';

/** What the user said to reading from the local index while Nexus is unreachable, asked once and kept. */
export type FailoverAnswer = 'unasked' | 'accepted' | 'declined';

/** The user's say in where reads come from, per account on this device. */
export interface ReadSourceChoice {
  /** Off reads from the local index alone. */
  useNexus: boolean;
  failover: FailoverAnswer;
}

export interface ReadSourceInputs {
  /** The sources this build has, in the order its deployment lists them. */
  build: readonly IndexerSource[];
  choice: ReadSourceChoice;
  /** Whether Nexus answers (`nexusHealth`). */
  reachable: boolean;
}

export const DEFAULT_READ_SOURCE_CHOICE: ReadSourceChoice = { useNexus: true, failover: 'unasked' };

/**
 * A visitor's, and anyone's before the session is known: there is no account to keep an answer for, so nobody can
 * agree to read from the local index while Nexus is unreachable, and Nexus reads as after a decline.
 */
const VISITOR_CHOICE: ReadSourceChoice = Object.freeze({ useNexus: true, failover: 'declined' });

// The same arrays every time, so a subscriber compares picks by identity.
const NEXUS: readonly IndexerSource[] = Object.freeze(['nexus']);
const LOCAL: readonly IndexerSource[] = Object.freeze(['local']);
const LOCAL_THEN_NEXUS: readonly IndexerSource[] = Object.freeze(['local', 'nexus']);

/**
 * Why reads come from where they do: `nexus` while Nexus reads; `build` when the build reads the local index first or
 * has no Nexus; `choice` when the user turned Nexus off; `failover` while Nexus is unreachable and the user agreed to
 * read from the local index meanwhile.
 */
export type ReadReason = 'nexus' | 'build' | 'choice' | 'failover';

/**
 * Why reads come from where they do now. A build with one source has no choice. `local,nexus` reads the local index
 * first while the user allows Nexus. A Nexus-first build reads Nexus, and the local index alone when the user turns
 * Nexus off, or while Nexus is unreachable once the user agreed to it.
 */
export function readReason({ build, choice, reachable }: ReadSourceInputs): ReadReason {
  if (!build.includes('local')) return 'nexus';
  if (!build.includes('nexus')) return 'build';
  if (!choice.useNexus) return 'choice';
  if (build[0] === 'local') return 'build';
  return !reachable && choice.failover === 'accepted' ? 'failover' : 'nexus';
}

/** The sources reads are asked of now, in order; `local,nexus` asks Nexus for what the local index cannot answer. */
export function pickReadSources(inputs: ReadSourceInputs): readonly IndexerSource[] {
  switch (readReason(inputs)) {
    case 'nexus':
      return NEXUS;
    case 'build':
      return inputs.build.includes('nexus') ? LOCAL_THEN_NEXUS : LOCAL;
    case 'choice':
    case 'failover':
      return LOCAL;
  }
}

/** Nexus is unreachable and the user has not said yet whether to read from the local index meanwhile. */
export function isFailoverOffered({ build, choice, reachable }: ReadSourceInputs): boolean {
  return (
    build[0] === 'nexus' && build.includes('local') && choice.useNexus && !reachable && choice.failover === 'unasked'
  );
}

const choiceKey = (owner: Pubky) => `${READ_SOURCE_CHOICE_PREFIX}${owner}`;

/** A stored value that is not a choice falls back to the default, field by field. */
function parseChoice(text: string | null): ReadSourceChoice {
  if (text === null) return DEFAULT_READ_SOURCE_CHOICE;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return DEFAULT_READ_SOURCE_CHOICE;
  }
  if (typeof raw !== 'object' || raw === null) return DEFAULT_READ_SOURCE_CHOICE;
  const { useNexus, failover } = raw as Partial<Record<keyof ReadSourceChoice, unknown>>;
  return {
    useNexus: typeof useNexus === 'boolean' ? useNexus : DEFAULT_READ_SOURCE_CHOICE.useNexus,
    failover:
      failover === 'accepted' || failover === 'declined' || failover === 'unasked'
        ? failover
        : DEFAULT_READ_SOURCE_CHOICE.failover,
  };
}

/** Storage access can throw, as in a private window: the default then holds for the session. */
function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // This tab still knows what it switched from.
  }
}

/**
 * Empties what the app's cache holds from the sources it read before: every cached stream and ranking, and the
 * notifications, whose membership and order differ between Nexus and the local index, and the freshness of every
 * cached post and user, so the ones on screen are read again. The mutes are the account's own list, not an answer, and
 * so are the user connections, which only the account's own follows write.
 */
async function dropAnsweredRows(): Promise<void> {
  const streams = [
    PostStreamModel.table,
    UnreadPostStreamModel.table,
    TagStreamModel.table,
    HotTagsModel.table,
    NotificationModel.table,
  ];
  const freshness = [PostTtlModel.table, UserTtlModel.table];
  await db.transaction('rw', [...streams, UserStreamModel.table, ...freshness], async () => {
    await Promise.all([
      ...[...streams, ...freshness].map((table) => table.clear()),
      UserStreamModel.table.where('id').notEqual(UserStreamTypes.MUTED).delete(),
    ]);
  });
}

/**
 * Where the app's reads come from now, and the one place that decides it: from the sources the build has, the user's
 * choice and whether Nexus answers. Every reader asks it at call time and every surface follows it through
 * `subscribe`, so a change reaches all of them at once.
 *
 * The choice is the account's on this device, in local storage, and every tab of the device follows a change. A
 * visitor has no account to keep one for, so a visitor has none and reads Nexus (`VISITOR_CHOICE`).
 *
 * The app's cache holds rows in Nexus's shape from whichever source answered, and counts and streams differ between
 * the two, so a switch empties what the sources before it answered and counts a generation, on which every surface
 * reads again (`reconcile`). Writes are untouched: they go to the homeserver whichever source reads.
 */
export class ReadSourceService {
  private constructor() {}

  /** The account whose choice applies, `null` for a visitor, `undefined` until the session is known. */
  private static owner: Pubky | null | undefined = undefined;

  /** The sources this tab last kept the cache to, `null` before its first look. */
  private static seen: string | null = null;

  private static generationCount = 0;

  /** What the last index of an account run in this tab said of who keeps it: another writer, or this device. */
  private static kept: { owner: Pubky; elsewhere: boolean } | null = null;

  private static switching: Promise<void> = Promise.resolve();

  /** Switches whose emptying of the cache has not finished: subscribers hear of nothing until it has. */
  private static pendingSwitches = 0;

  /** The parsed choice per stored text, so readers get the same object until the text changes. */
  private static parsed: { text: string | null; choice: ReadSourceChoice } = {
    text: null,
    choice: DEFAULT_READ_SOURCE_CHOICE,
  };

  private static readonly listeners = new Set<() => void>();

  private static inputs(): ReadSourceInputs {
    return { build: getIndexerSources(), choice: this.choice(), reachable: nexusHealth.reachable() };
  }

  /** The sources reads are asked of now, in order: the same array until the pick changes. */
  static sources(): readonly IndexerSource[] {
    return pickReadSources(this.inputs());
  }

  /** Why reads come from the sources they do now. */
  static reason(): ReadReason {
    return readReason(this.inputs());
  }

  /** Whether the app waits for the user to say if it may read from the local index while Nexus is unreachable. */
  static failoverOffered(): boolean {
    return isFailoverOffered(this.inputs());
  }

  /**
   * Whether another writer holding the indexer lock keeps the account's local index, so reading it loads files instead
   * of building it. Known only once an index of the account ran in this tab: `false` until then.
   */
  static keptElsewhere(): boolean {
    return this.kept !== null && this.kept.owner === this.owner && this.kept.elsewhere;
  }

  /** What the account's running index says of who keeps it; it stands after the index stops, until another says. */
  static setKeptElsewhere(owner: Pubky, elsewhere: boolean): void {
    if (this.kept?.owner === owner && this.kept.elsewhere === elsewhere) return;
    this.kept = { owner, elsewhere };
    this.notify();
  }

  /** The choice that applies now: the account's on this device, or the visitor's. */
  static choice(): ReadSourceChoice {
    if (this.owner === null || this.owner === undefined) return VISITOR_CHOICE;
    const text = readStored(choiceKey(this.owner));
    if (text !== this.parsed.text) this.parsed = { text, choice: parseChoice(text) };
    return this.parsed.choice;
  }

  /** Makes the account's choice apply, a visitor's for `null`. */
  static setOwner(owner: Pubky | null): void {
    if (owner === this.owner) return;
    this.owner = owner;
    this.notify();
  }

  static setUseNexus(useNexus: boolean): void {
    this.writeChoice({ useNexus });
  }

  /** Keeps the user's answer to reading from the local index while Nexus is unreachable, for every later time. */
  static answerFailover(accepted: boolean): void {
    this.writeChoice({ failover: accepted ? 'accepted' : 'declined' });
  }

  /** Calls `listener` after any input of the pick changed: the sources, the failover offer or both may differ. */
  static subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** How many times this tab's reads moved to other sources; a surface keyed on it reads again. */
  static generation(): number {
    return this.generationCount;
  }

  /** Settles once the cache holds nothing the sources before the last switch answered. */
  static settled(): Promise<void> {
    return this.switching;
  }

  /** Test-only: no session known and no switch seen. */
  static reset(): void {
    this.owner = undefined;
    this.parsed = { text: null, choice: DEFAULT_READ_SOURCE_CHOICE };
    this.seen = null;
    this.generationCount = 0;
    this.kept = null;
    this.switching = Promise.resolve();
    this.pendingSwitches = 0;
  }

  /** Keeps the account's choice; without an account there is nobody to keep it for. */
  private static writeChoice(patch: Partial<ReadSourceChoice>): void {
    if (this.owner === null || this.owner === undefined) return;
    try {
      localStorage.setItem(choiceKey(this.owner), JSON.stringify({ ...this.choice(), ...patch }));
    } catch {
      return;
    }
    this.notify();
  }

  /**
   * Keeps the cache to the pick, then tells every subscriber an input of it may have changed: at once, or, while a
   * switch empties the cache, once it is done, so nothing they read in the meantime lands among rows being deleted.
   */
  static notify(): void {
    if (this.reconcile() || this.pendingSwitches > 0) return;
    for (const listener of this.listeners) listener();
  }

  /**
   * Keeps the cache to the sources picked now, once the session is known. The device's cache is emptied once per
   * switch, by the first tab to make it, and marked with the new sources only once it is (`READ_SOURCE_CACHE_KEY`): a
   * reload or another tab before then empties it again. Every tab that switches counts a generation. A tab's first
   * look empties only a cache other sources filled; a cache from before the sources could change counts as filled by
   * them.
   *
   * @returns Whether a switch began, whose subscribers are told once it is done
   */
  private static reconcile(): boolean {
    if (this.owner === undefined) return false;
    const sources = this.sources().join(',');
    if (sources === this.seen) return false;
    const previous = this.seen;
    this.seen = sources;
    const filled = readStored(READ_SOURCE_CACHE_KEY) ?? previous;
    const stale = filled !== null && filled !== sources;
    if (previous === null && !stale) {
      writeStored(READ_SOURCE_CACHE_KEY, sources);
      return false;
    }
    this.pendingSwitches += 1;
    this.switching = this.switching
      .then(async () => {
        if (stale) await dropAnsweredRows();
        writeStored(READ_SOURCE_CACHE_KEY, sources);
      })
      .catch((error: unknown) => Logger.warn('Cached reads not emptied on a read source switch', { error }))
      .then(() => {
        this.pendingSwitches -= 1;
        this.generationCount += 1;
        this.notify();
      });
    return true;
  }
}

// What changes the pick outside this tab's calls: Nexus turning, another tab's choice.
nexusHealth.subscribe(() => ReadSourceService.notify());
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key?.startsWith(READ_SOURCE_CHOICE_PREFIX)) ReadSourceService.notify();
  });
}
