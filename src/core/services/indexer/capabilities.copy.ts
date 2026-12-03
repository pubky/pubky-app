import type { MissingReason } from '@/libs/indexer';
import type { CapabilityClass, CapabilityId } from '@/libs/indexer/social';

/** The words of one feature: `name` in the What works list (`null` when that list leaves it out), `line` in its note. */
export interface CapabilityCopy {
  name: string | null;
  line: string;
  /** Where its note leads, in place of What works: the Network page section that changes it. */
  action?: { label: string; anchor: string };
}

const FEEDS = 'Friends, All and custom feeds';
const CHANGE_REACH = { label: 'Change Reach', anchor: 'controls' };

// Every id of the library's table, so a feature added there does not compile until it has words here.
export const CAPABILITY_COPY: Record<CapabilityId, CapabilityCopy> = {
  'feed.following': { name: 'Your Following feed', line: 'Posts from the people you follow.' },
  'feed.friends': { name: FEEDS, line: 'Posts from your network only.' },
  'feed.all': { name: FEEDS, line: 'Posts from your network only.' },
  'feed.custom': { name: FEEDS, line: 'Posts from your network only.' },
  'feed.wot': { name: 'My network feed', line: 'My network needs a wider Reach.', action: CHANGE_REACH },
  'feed.tagged_as': { name: 'Tagged as feeds', line: 'Tagged as needs a wider Reach.', action: CHANGE_REACH },
  replies: { name: 'Replies', line: 'Replies from your network only.' },
  notifications: {
    name: 'Notifications',
    line: 'Notifications from your network and the history this device has read. Undone tags and follows are not listed.',
  },
  followers: { name: 'Followers', line: 'Followers from your network only.' },
  friends: { name: 'Friends', line: 'Friends from your network only.' },
  'search.posts': { name: 'Search', line: 'Posts from your network only, newest first.' },
  'search.people': { name: 'Search', line: 'People from your network only. Paste a pubky to find anyone.' },
  'search.tags': { name: 'Search', line: 'Tagged by people in your network only.' },
  rankings: {
    name: 'Trending and who to follow',
    line: 'Ranked over your network and the history this device has read.',
  },
  collections: { name: 'Collections to discover', line: 'Collections from your network only.' },
  suggestions: { name: 'Suggested people and interests', line: 'Suggestions from your network only.' },
  moderation: { name: 'Moderation labels', line: 'Labels come from the moderation account. Follow it to see them.' },
  counts: { name: 'Counts', line: 'Counted over your network and the history this device has read.' },
  // A moment of the first visit, not a feature: the What works list leaves it out
  first_read: { name: null, line: 'Your first read can take a moment to arrive.' },
  'tags.arriving': { name: 'Tags on posts', line: 'Tags can take a moment to arrive.' },
  files: { name: 'Images and attachments', line: 'Attachments can take a moment to arrive.' },
  'outside.on_demand': {
    name: 'Profiles and posts of people outside your network, once you open them',
    line: 'Not in your network. Loaded from their homeserver.',
  },
  'feed.older': { name: 'Older posts', line: 'Older posts can take a moment to arrive.' },
  'outside.inbox': {
    name: 'Replies, mentions and follows from people outside your network, until homeservers offer an inbox',
    line: 'Replies, mentions and follows from people outside your network are not available in this version.',
  },
  'outside.graph': {
    name: 'Followers of people outside your network, and their counts',
    line: 'Followers and counts of people outside your network are not available in this version.',
  },
  'visitor.network': { name: null, line: 'Sign in to see this from your network.' },
  unserved: { name: null, line: 'This view is not available in this version.' },
};

/** The four classes as the What works section names them, each with the line under its list. */
export const CAPABILITY_CLASS_COPY: Record<CapabilityClass, { title: string; line: string | null }> = {
  works: {
    title: 'Works',
    line: 'Posting, replying, tags, bookmarks, collections, profiles and settings work as usual.',
  },
  network: { title: 'In your network', line: null },
  slower: { title: 'Still arriving', line: null },
  unavailable: { title: 'Not available', line: null },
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
  title: 'What works in this version',
  navLabel: 'What works',
  link: 'What works',
  description:
    'Your network is the people this device reads: the people you follow and, as far as Reach goes, the people they follow. Nothing here sees all of Pubky, so a few things work differently.',
  /** The section's anchor on the Network page. */
  anchor: 'what-works',
} as const;
