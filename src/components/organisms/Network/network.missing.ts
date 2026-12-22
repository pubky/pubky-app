import type { HomeserverFacts, MissingUser } from '@synonymdev/pubky-indexer';
import type { History, Ties } from '@synonymdev/pubky-indexer/social';
import { formatCount, formatDate, formatRelative, plural } from './network.format';

/** Why a person could not be read, as the page groups them: by what it takes to read them again. */
export type MissingCause = 'noRecord' | 'moved' | 'homeserverDown' | 'checkFailed';

/** The groups in page order: the cause most likely to last first, where a decision is needed. */
export const CAUSES: readonly MissingCause[] = ['noRecord', 'moved', 'homeserverDown', 'checkFailed'];

export function causeOf(missing: MissingUser): MissingCause {
  switch (missing.reason) {
    case 'noPacket':
      return 'noRecord';
    case 'notOnHomeserver':
      return 'moved';
    case 'homeserverFailing':
      return 'homeserverDown';
    case 'lookupFailed':
    case 'lookupRefused':
      return 'checkFailed';
  }
}

/** What a group says once for all its people: the cause, what happens next and what can be done about it. */
export interface CauseCopy {
  heading: string;
  cause: string;
  next: string;
  remedy: string;
}

export function causeCopy(cause: MissingCause, packetsUnverifiable: boolean): CauseCopy {
  switch (cause) {
    case 'noRecord':
      return {
        heading: 'No record of where their data lives',
        cause:
          'Every Pubky account publishes a small record that says which homeserver keeps its data. The lookup relays have none for these people, so nothing of theirs can be read.',
        next: 'Each is looked up again later, less often each time, and at least every 6 hours.',
        remedy:
          'They can publish it again by signing in to a Pubky app. A key that was never an account stays like this: mute it to stop looking.',
      };
    case 'moved':
      return {
        heading: 'Moved to a homeserver that has none of their data',
        cause:
          'Their record points to a new homeserver, but it holds none of their posts or follows yet. What their previous homeserver served still shows.',
        next: 'Read again at every sync.',
        remedy: 'They can finish moving their data, or point their record back to the homeserver that has it.',
      };
    case 'homeserverDown':
      return {
        heading: 'Their homeserver is not answering',
        cause: 'The homeserver that keeps their data did not answer. This is often temporary.',
        next: 'Tried again after a pause that grows while it keeps failing.',
        remedy: 'If it lasts, they can move to another homeserver.',
      };
    case 'checkFailed':
      return packetsUnverifiable
        ? {
            heading: 'Their record could not be checked',
            cause: 'This browser cannot check the signature on a record, so nobody new can be looked up here.',
            next: 'Tried again at the next sync.',
            remedy: 'Nothing on their side. A recent Chrome, Safari or Firefox can check records.',
          }
        : {
            heading: 'Their record could not be checked',
            cause: 'The lookup relays did not answer or asked to wait. This is about the lookup, not about them.',
            next: 'Tried again at the next sync.',
            remedy: 'Nothing on their side.',
          };
  }
}

/** One person the last sync could not read, with what this device knows of them. */
export interface MissingPerson {
  missing: MissingUser;
  /** The name their profile gives, `null` when this device holds none. */
  name: string | null;
  /** What ties the account to them, `null` when the index cannot say. */
  ties: Ties | null;
}

export interface MissingGroup {
  cause: MissingCause;
  people: MissingPerson[];
}

/** Followed by the account first, then the newest interaction, then the most followers, then by name or key. */
function weigh(a: MissingPerson, b: MissingPerson): number {
  const followed = Number(b.ties?.followed ?? false) - Number(a.ties?.followed ?? false);
  if (followed !== 0) return followed;
  const last = (b.ties?.last?.atMs ?? 0) - (a.ties?.last?.atMs ?? 0);
  if (last !== 0) return last;
  const followers = (b.ties?.followers.length ?? 0) - (a.ties?.followers.length ?? 0);
  if (followers !== 0) return followers;
  return (a.name ?? a.missing.user).localeCompare(b.name ?? b.missing.user);
}

/** The people by cause, in page order, each group sorted by how much the person seems to matter to the account. */
export function groupMissing(people: readonly MissingPerson[]): MissingGroup[] {
  return CAUSES.map((cause) => ({
    cause,
    people: people.filter(({ missing }) => causeOf(missing) === cause).sort(weigh),
  })).filter(({ people: members }) => members.length > 0);
}

/** "Ana", "Ana and Ben", "Ana, Ben and 3 others": names where known, short keys else. */
export function namesLine(users: readonly string[], nameOf: (user: string) => string, shown = 2): string {
  const named = users.slice(0, shown).map(nameOf);
  const rest = users.length - named.length;
  if (rest > 0) return `${named.join(', ')} and ${plural(rest, 'other', 'others')}`;
  return named.join(' and ');
}

/** The one line a collapsed entry says of the tie: who follows them. */
export function tieLine(ties: Ties | null, nameOf: (user: string) => string): string {
  if (ties === null) return 'Not known on this device who follows them';
  const others = ties.followers.length;
  if (ties.followed && others > 0) {
    return `You and ${plural(others, 'person', 'people')} in your network follow them`;
  }
  if (ties.followed) return 'You follow them';
  if (others > 0) return `Followed by ${namesLine(ties.followers, nameOf)} in your network`;
  return 'Nobody in your network follows them, as far as this device holds';
}

/** "on this device", or "on this device since Nov 9" when the account's own posts and tags are held only from then. */
export function heldSince(held: History): string {
  return held.complete || held.sinceMs === null ? 'on this device' : `on this device since ${formatDate(held.sinceMs)}`;
}

/** The account's newest interaction with the person, or what the device can say of there being none. */
export function lastLine(ties: Ties | null, nowMs: number): string {
  if (ties === null) return 'Your interactions with them are not known on this device';
  const { last } = ties;
  if (last === null) return `No replies, shares, mentions or tags from you ${heldSince(ties.held)}`;
  const when = formatRelative(last.atMs, nowMs);
  switch (last.kind) {
    case 'reply':
      return `You replied to them ${when}`;
    case 'share':
      return `You shared their post ${when}`;
    case 'mention':
      return `You mentioned them ${when}`;
    case 'tag':
      return ties.tags[0]?.postId === null ? `You tagged them ${when}` : `You tagged their post ${when}`;
  }
}

/** When the account followed them, as far as the index dates it. */
export function followLine(ties: Ties): string | null {
  if (!ties.followed) return null;
  return ties.followedAtMs === null ? 'You follow them' : `You followed them on ${formatDate(ties.followedAtMs)}`;
}

/** When they were tried and when they are tried next, in the words of what is tried: a lookup or a read. */
export function triesLine(missing: MissingUser, nowMs: number): string {
  const lookup = missing.reason === 'noPacket' || missing.reason.startsWith('lookup');
  const tried = `${lookup ? 'Last looked up' : 'Last tried'} ${formatRelative(missing.triedAt, nowMs)}`;
  const what = lookup ? 'Next lookup' : 'Next try';
  const { retryAt } = missing;
  if (retryAt === null || retryAt <= nowMs) return `${tried}. ${what} at the next sync.`;
  if (retryAt - nowMs < 60 * 1000) return `${tried}. ${what} within a minute.`;
  return `${tried}. ${what} ${formatRelative(retryAt, nowMs)}.`;
}

/** What the lookups or the homeserver said of them, when it adds to the cause; `null` when it does not. */
export function sourceLine(
  missing: MissingUser,
  { relays, homeserver, nowMs }: { relays: number; homeserver: HomeserverFacts | null; nowMs: number },
): string | null {
  switch (missing.reason) {
    case 'noPacket':
      return relays === 0
        ? null
        : `None of the ${formatCount(relays)} lookup relays this device asks has a record for them.`;
    case 'homeserverFailing': {
      const moved =
        missing.previous === undefined ? '' : ' They moved to it recently: what the one before served shows.';
      const lastRead = homeserver?.lastReadAt ?? null;
      return lastRead === null
        ? `Their homeserver has not answered since this app opened.${moved}`
        : `Their homeserver last answered ${formatRelative(lastRead, nowMs)}.${moved}`;
    }
    case 'lookupFailed':
      return relays === 0
        ? null
        : `None of the ${formatCount(relays)} lookup relays this device asks gave an answer that could be checked.`;
    case 'lookupRefused':
      return 'The lookup relays asked this device to wait before asking again.';
    default:
      return null;
  }
}

/** What unfollowing changes for the list: whether others keep the person in the network. */
export function unfollowedLine(ties: Ties | null, nameOf: (user: string) => string): string {
  const others = ties?.followers ?? [];
  return others.length === 0
    ? 'You unfollowed them. They leave this list after the next sync.'
    : `You unfollowed them. They stay in your network while ${namesLine(others, nameOf)} ${others.length === 1 ? 'follows' : 'follow'} them.`;
}
