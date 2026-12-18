import type { MissingUser } from '@synonymdev/pubky-indexer';
import type { Ties } from '@synonymdev/pubky-indexer/social';
import { describe, expect, it } from 'vitest';
import {
  causeCopy,
  causeOf,
  followLine,
  groupMissing,
  lastLine,
  type MissingPerson,
  sourceLine,
  tieLine,
  triesLine,
  unfollowedLine,
} from './network.missing';

const NOW = Date.UTC(2026, 11, 1, 12);
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const missingOf = (user: string, overrides: Partial<MissingUser> = {}): MissingUser => ({
  user,
  reason: 'noPacket',
  homeserver: null,
  error: null,
  triedAt: NOW - 5 * MINUTE,
  retryAt: NOW + 25 * MINUTE,
  ...overrides,
});

const tiesOf = (overrides: Partial<Ties> = {}): Ties => ({
  followed: false,
  followedAtMs: null,
  followsYou: false,
  followers: [],
  replies: [],
  shares: [],
  mentions: [],
  tags: [],
  last: null,
  held: { complete: true, sinceMs: null, held: false },
  ...overrides,
});

const personOf = (user: string, missing: Partial<MissingUser>, ties: Partial<Ties> | null = {}): MissingPerson => ({
  missing: missingOf(user, missing),
  name: null,
  ties: ties === null ? null : tiesOf(ties),
});

const NAMES: Record<string, string> = { ana: 'Ana', ben: 'Ben' };
const nameOf = (user: string) => NAMES[user] ?? user.toUpperCase();

describe('groupMissing', () => {
  it('groups by cause, the lasting causes first, and puts who matters to the account first in each', () => {
    const groups = groupMissing([
      personOf('refused', { reason: 'lookupRefused', retryAt: null }),
      personOf('down', { reason: 'homeserverFailing', homeserver: 'hs' }),
      personOf('stranger', {}, { followers: ['ana'] }),
      personOf('tagged', {}, { followers: ['ana'], last: { kind: 'tag', atMs: NOW - DAY } }),
      personOf('friend', {}, { followed: true }),
      personOf('moved', { reason: 'notOnHomeserver', homeserver: 'hs-new', previous: 'hs-old' }),
      personOf('failed', { reason: 'lookupFailed' }),
    ]);

    expect(groups.map(({ cause }) => cause)).toEqual(['noRecord', 'moved', 'homeserverDown', 'checkFailed']);
    expect(groups[0].people.map(({ missing }) => missing.user)).toEqual(['friend', 'tagged', 'stranger']);
    expect(groups[3].people.map(({ missing }) => missing.user)).toEqual(['failed', 'refused']);
  });

  it('says what a group is about once, in words without the technical terms', () => {
    for (const cause of ['noRecord', 'moved', 'homeserverDown', 'checkFailed'] as const) {
      const copy = Object.values(causeCopy(cause, false)).join(' ');
      expect(copy).not.toMatch(/pkarr|indexer|nexus|hop|DHT/i);
      expect(copy).not.toMatch(/[\u2013\u2014]/);
    }
    expect(causeOf(missingOf('x', { reason: 'lookupRefused' }))).toBe('checkFailed');
    expect(causeCopy('checkFailed', true).cause).toContain('This browser cannot check');
  });
});

describe('person lines', () => {
  it('says who follows them, the account first, others by name', () => {
    expect(tieLine(tiesOf({ followed: true }), nameOf)).toBe('You follow them');
    expect(tieLine(tiesOf({ followed: true, followers: ['ana', 'ben'] }), nameOf)).toBe(
      'You and 2 people in your network follow them',
    );
    expect(tieLine(tiesOf({ followers: ['ana', 'ben', 'cy', 'di'] }), nameOf)).toBe(
      'Followed by Ana, Ben and 2 others in your network',
    );
    expect(tieLine(tiesOf({ followers: ['ana'] }), nameOf)).toBe('Followed by Ana in your network');
  });

  it('names the newest interaction, and an absence only as far back as the device holds the account’s posts', () => {
    expect(lastLine(tiesOf({ last: { kind: 'reply', atMs: NOW - 2 * DAY } }), NOW)).toBe(
      'You replied to them 2 days ago',
    );
    expect(
      lastLine(
        tiesOf({
          last: { kind: 'tag', atMs: NOW - DAY },
          tags: [{ label: 'rust', atMs: NOW - DAY, postId: 'p1' }],
        }),
        NOW,
      ),
    ).toBe('You tagged their post yesterday');
    expect(lastLine(tiesOf(), NOW)).toBe('No replies, shares, mentions or tags from you on this device');
    const since = Date.UTC(2026, 10, 9, 12);
    expect(lastLine(tiesOf({ held: { complete: false, sinceMs: since, held: false } }), NOW)).toBe(
      'No replies, shares, mentions or tags from you on this device since Nov 9, 2026',
    );
    expect(lastLine(null, NOW)).not.toMatch(/never/i);
  });

  it('dates the follow when the index can', () => {
    expect(followLine(tiesOf({ followed: true, followedAtMs: Date.UTC(2026, 2, 3, 12) }))).toBe(
      'You followed them on Mar 3, 2026',
    );
    expect(followLine(tiesOf({ followed: true }))).toBe('You follow them');
    expect(followLine(tiesOf())).toBeNull();
  });

  it('says when they were tried and when they are tried next, by backoff, not every minute', () => {
    expect(triesLine(missingOf('x'), NOW)).toBe('Last looked up 5 minutes ago. Next lookup in 25 minutes.');
    expect(triesLine(missingOf('x', { reason: 'lookupRefused', retryAt: null }), NOW)).toBe(
      'Last looked up 5 minutes ago. Next lookup at the next sync.',
    );
    expect(
      triesLine(missingOf('x', { reason: 'homeserverFailing', homeserver: 'hs', retryAt: NOW + 30_000 }), NOW),
    ).toBe('Last tried 5 minutes ago. Next try within a minute.');
  });

  it('adds what the lookups and the homeserver said', () => {
    expect(sourceLine(missingOf('x'), { relays: 2, homeserver: null, nowMs: NOW })).toBe(
      'None of the 2 lookup relays this device asks has a record for them.',
    );
    const down = missingOf('x', { reason: 'homeserverFailing', homeserver: 'hs' });
    expect(sourceLine(down, { relays: 2, homeserver: null, nowMs: NOW })).toBe(
      'Their homeserver has not answered since this app opened.',
    );
    const facts = {
      homeserver: 'hs',
      users: 1,
      lastReadAt: NOW - 2 * 60 * MINUTE,
      lastError: null,
      lastErrorAt: null,
      lastRefusedAt: null,
      medianMs: null,
      backoffUntil: null,
      answering: false,
    };
    expect(sourceLine(down, { relays: 2, homeserver: facts, nowMs: NOW })).toBe(
      'Their homeserver last answered 2 hours ago.',
    );
    expect(sourceLine(missingOf('x', { reason: 'lookupFailed' }), { relays: 2, homeserver: null, nowMs: NOW })).toBe(
      'None of the 2 lookup relays this device asks gave an answer that could be checked.',
    );
    expect(sourceLine(missingOf('x', { reason: 'lookupRefused' }), { relays: 2, homeserver: null, nowMs: NOW })).toBe(
      'The lookup relays asked this device to wait before asking again.',
    );
    expect(
      sourceLine(missingOf('x', { reason: 'notOnHomeserver', homeserver: 'hs' }), {
        relays: 2,
        homeserver: null,
        nowMs: NOW,
      }),
    ).toBe(null);
  });

  it('says whether an unfollowed person stays in the network through others', () => {
    expect(unfollowedLine(tiesOf(), nameOf)).toBe('You unfollowed them. They leave this list after the next sync.');
    expect(unfollowedLine(tiesOf({ followers: ['ana'] }), nameOf)).toBe(
      'You unfollowed them. They stay in your network while Ana follows them.',
    );
  });
});
