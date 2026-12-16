import { getIndexerSources, READ_SOURCE_CHOICE_PREFIX } from '@/config/nexus';
import type { IndexerSource } from '@/libs/runtime-config/runtime-config.schema';
import type { Pubky } from '@/models/models.types';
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

// The same arrays every time, so a subscriber compares picks by identity.
const NEXUS: readonly IndexerSource[] = Object.freeze(['nexus']);
const LOCAL: readonly IndexerSource[] = Object.freeze(['local']);
const LOCAL_THEN_NEXUS: readonly IndexerSource[] = Object.freeze(['local', 'nexus']);

/**
 * The sources reads are asked of now, in order. A build with one source has no choice. `local,nexus` reads the local
 * index first and asks Nexus for what it cannot answer, while the user allows Nexus. A Nexus-first build reads Nexus,
 * and the local index alone when the user turns Nexus off, or while Nexus is unreachable once the user agreed to it.
 */
export function pickReadSources({ build, choice, reachable }: ReadSourceInputs): readonly IndexerSource[] {
  if (!build.includes('local')) return NEXUS;
  if (!build.includes('nexus')) return LOCAL;
  if (!choice.useNexus) return LOCAL;
  if (build[0] === 'local') return LOCAL_THEN_NEXUS;
  return !reachable && choice.failover === 'accepted' ? LOCAL : NEXUS;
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

/**
 * Where the app's reads come from now, and the one place that decides it: from the sources the build has, the user's
 * choice and whether Nexus answers. Every reader asks it at call time and every surface follows it through
 * `subscribe`, so a change reaches all of them at once.
 *
 * The choice is the account's on this device, in local storage, and every tab of the device follows a change. A
 * visitor has no account to keep it for: theirs lasts the session.
 */
export class ReadSourceService {
  private constructor() {}

  /** The account whose choice applies, `null` for a visitor. */
  private static owner: Pubky | null = null;

  private static visitorChoice: ReadSourceChoice = DEFAULT_READ_SOURCE_CHOICE;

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

  /** Whether the app waits for the user to say if it may read from the local index while Nexus is unreachable. */
  static failoverOffered(): boolean {
    return isFailoverOffered(this.inputs());
  }

  /** The choice that applies now: the account's on this device, or the visitor's. */
  static choice(): ReadSourceChoice {
    if (this.owner === null) return this.visitorChoice;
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

  /** Test-only: a visitor's default choice, with no owner. */
  static reset(): void {
    this.owner = null;
    this.visitorChoice = DEFAULT_READ_SOURCE_CHOICE;
    this.parsed = { text: null, choice: DEFAULT_READ_SOURCE_CHOICE };
  }

  private static writeChoice(patch: Partial<ReadSourceChoice>): void {
    const next = { ...this.choice(), ...patch };
    if (this.owner === null) {
      this.visitorChoice = next;
    } else {
      try {
        localStorage.setItem(choiceKey(this.owner), JSON.stringify(next));
      } catch {
        return;
      }
    }
    this.notify();
  }

  /** Tells every subscriber an input of the pick may have changed. */
  static notify(): void {
    for (const listener of this.listeners) listener();
  }
}

// What changes the pick outside this tab's calls: Nexus turning, another tab's choice.
nexusHealth.subscribe(() => ReadSourceService.notify());
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key?.startsWith(READ_SOURCE_CHOICE_PREFIX)) ReadSourceService.notify();
  });
}
