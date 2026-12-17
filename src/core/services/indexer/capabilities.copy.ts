import type { MissingReason } from '@/libs/indexer';
import type { CapabilityId } from '@/libs/indexer/social';

/** The words of one feature: the line of its note. */
export interface CapabilityCopy {
  line: string;
  /** Where its note leads, in place of What works: the Network page section that changes it. */
  action?: { label: string; anchor: string };
}

const CHANGE_REACH = { label: 'Change Reach', anchor: 'reach' };

// Every id of the library's table, so a feature added there does not compile until it has words here.
export const CAPABILITY_COPY: Record<CapabilityId, CapabilityCopy> = {
  'feed.following': { line: 'Posts from the people you follow.' },
  'feed.friends': { line: 'Posts from your network only.' },
  'feed.all': { line: 'Posts from your network only.' },
  'feed.custom': { line: 'Posts from your network only.' },
  'feed.wot': { line: 'My network needs a wider Reach.', action: CHANGE_REACH },
  'feed.tagged_as': { line: 'Tagged as needs a wider Reach.', action: CHANGE_REACH },
  replies: { line: 'Replies from your network only.' },
  notifications: {
    line: 'Notifications from your network and the history this device has read. Undone tags and follows are not listed.',
  },
  followers: { line: 'Followers from your network only.' },
  friends: { line: 'Friends from your network only.' },
  'search.posts': { line: 'Posts from your network only, newest first.' },
  'search.people': { line: 'People from your network only. Paste a pubky to find anyone.' },
  'search.tags': { line: 'Tagged by people in your network only.' },
  rankings: {
    line: 'Ranked over your network and the history this device has read.',
  },
  collections: { line: 'Collections from your network only.' },
  suggestions: { line: 'Suggestions from your network only.' },
  moderation: { line: 'Labels come from the moderation account. Follow it to see them.' },
  counts: { line: 'Counted over your network and the history this device has read.' },
  first_read: { line: 'Your first read can take a moment to arrive.' },
  'tags.arriving': { line: 'Tags can take a moment to arrive.' },
  files: { line: 'Attachments can take a moment to arrive.' },
  'outside.on_demand': {
    line: 'Not in your network. Loaded from their homeserver.',
  },
  'feed.older': { line: 'Older posts can take a moment to arrive.' },
  'outside.inbox': {
    line: 'Replies, mentions and follows from people outside your network are not available in P2P.',
  },
  'outside.graph': {
    line: 'Followers and counts of people outside your network are not available in P2P.',
  },
  'visitor.network': { line: 'Sign in to see this from your network.' },
  unserved: { line: 'This view is not available in P2P.' },
};

/** Why the account's own data could not be read, in one sentence: the seed's reason of the last sync. */
export function ownDataLine(reason: MissingReason): string {
  switch (reason) {
    case 'notOnHomeserver':
      return 'Your pubky now points to a homeserver that holds none of your data.';
    case 'homeserverFailing':
      return 'Your homeserver is not answering.';
    case 'noPacket':
      return 'There is no record of where your data lives.';
    case 'lookupFailed':
    case 'lookupRefused':
      return 'Where your data lives could not be looked up yet.';
  }
}

/**
 * Who to follow with nothing to suggest, true for the state: the account's own follows could not be read, the network
 * is still arriving (whom the reader follows too, during a first read), the reader follows nobody, or the people they
 * follow follow nobody new.
 */
export function suggestionsEmptyLine({
  following,
  firstRead,
  ownMissing = null,
}: {
  following: number;
  firstRead: boolean;
  /** The seed's reason of the last sync (`seedMissing`), `null` when it read them. */
  ownMissing?: MissingReason | null;
}): string {
  if (ownMissing !== null) return `${ownDataLine(ownMissing)} Suggestions come from whom you follow once that is read.`;
  if (firstRead) return 'Suggestions show up as your network arrives.';
  if (following === 0) return 'Follow someone to see who they follow.';
  return 'No suggestions yet. They come from who the people you follow follow.';
}

/** The tag on a title, a ranking or a count that ranges over the network. */
export const CAPABILITY_TAG = 'In your network';

export const WHAT_WORKS = {
  link: 'What works',
  /** The section's anchor on the Network page. */
  anchor: 'what-works',
} as const;
