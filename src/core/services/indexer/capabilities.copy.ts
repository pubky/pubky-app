import type { CapabilityClass, CapabilityId } from '@/libs/indexer/social';

/** The words of one feature: `name` in the What works list (`null` when that list leaves it out), `line` in its note. */
export interface CapabilityCopy {
  name: string | null;
  line: string;
}

const FEEDS = 'Friends, All and custom feeds';

// Every id of the library's table, so a feature added there does not compile until it has words here.
export const CAPABILITY_COPY: Record<CapabilityId, CapabilityCopy> = {
  'feed.following': { name: 'Your Following feed', line: 'Posts from the people you follow.' },
  'feed.friends': { name: FEEDS, line: 'Posts from your network only.' },
  'feed.all': { name: FEEDS, line: 'Posts from your network only.' },
  'feed.custom': { name: FEEDS, line: 'Posts from your network only.' },
  'feed.wot': { name: 'My network feed', line: 'Needs a wider Reach. Change it on the Network page.' },
  'feed.tagged_as': { name: 'Tagged as feeds', line: 'Needs a wider Reach. Change it on the Network page.' },
  replies: { name: 'Replies', line: 'Replies from your network only.' },
  notifications: { name: 'Notifications', line: 'Notifications from your network only.' },
  followers: { name: 'Followers', line: 'Followers from your network only.' },
  'search.posts': { name: 'Search', line: 'Posts from your network only, newest first.' },
  'search.people': { name: 'Search', line: 'People from your network only. Paste a pubky to find anyone.' },
  'search.tags': { name: 'Search', line: 'Tagged by people in your network only.' },
  rankings: { name: 'Trending and who to follow', line: 'Ranked over your network only.' },
  collections: { name: 'Collections to discover', line: 'Collections from your network only.' },
  suggestions: { name: 'Suggested people and interests', line: 'Suggestions from your network only.' },
  moderation: { name: 'Moderation labels', line: 'Labels come from the moderation account. Follow it to see them.' },
  counts: { name: 'Counts', line: 'Counted over your network only.' },
  first_read: { name: 'Your first read', line: 'Your first read can take a moment to arrive.' },
  'tags.arriving': { name: 'Tags on posts', line: 'Tags can take a moment to arrive.' },
  files: { name: 'Images and attachments', line: 'Attachments can take a moment to arrive.' },
  'outside.on_demand': {
    name: 'People outside your network',
    line: 'Not in your network. Loaded from their homeserver.',
  },
  'feed.older': { name: 'Older posts', line: 'Older posts can take a moment to arrive.' },
  'outside.inbox': {
    name: 'Replies, mentions and follows from people outside your network',
    line: 'Replies, mentions and follows from people outside your network are not available in this version.',
  },
  'outside.graph': {
    name: 'Followers and counts of people outside your network',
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
  unavailable: {
    title: 'Not available',
    line: 'Replies, mentions and follows from outside your network arrive once homeservers have an inbox.',
  },
};

/** The tag on a title, a ranking or a count that ranges over the network. */
export const CAPABILITY_TAG = 'In your network';

export const WHAT_WORKS = {
  title: 'What works in this version',
  navLabel: 'What works',
  link: 'What works',
  description:
    'This version reads the people you follow, and the people they follow, straight from their homeservers. Nothing sees the whole network, so a few things work differently.',
  visitor: 'Sign in to read your own network.',
  /** The section's anchor on the Network page. */
  anchor: 'what-works',
} as const;
