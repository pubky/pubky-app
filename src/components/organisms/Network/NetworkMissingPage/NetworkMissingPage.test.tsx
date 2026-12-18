import type { MissingUser } from '@synonymdev/pubky-indexer';
import type { SocialPost, Ties } from '@synonymdev/pubky-indexer/social';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexerController } from '@/controllers/indexer/indexer';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import type { IndexerStatus } from '@/services/indexer/indexer.types';
import { indexerStatusOf } from '@/test-utils/indexer';
import { NetworkMissingPage } from './NetworkMissingPage';

const fake = vi.hoisted(() => ({
  status: null as unknown,
  missing: [] as unknown[],
  ties: new Map<string, unknown>(),
  names: new Map<string, string>(),
  statusListeners: new Set<() => void>(),
}));

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: {
    getLocalIndexStatus: vi.fn(() => fake.status),
    subscribeLocalIndexStatus: vi.fn((listener: () => void) => {
      fake.statusListeners.add(listener);
      return () => fake.statusListeners.delete(listener);
    }),
    getLocalIndexMissing: vi.fn(() => fake.missing),
    getLocalIndexName: vi.fn((user: string) => fake.names.get(user) ?? null),
    getLocalIndexHomeservers: vi.fn(() => []),
    getLocalIndexTies: vi.fn(
      (users: string[]) =>
        new Map(users.flatMap((user) => (fake.ties.has(user) ? [[user, fake.ties.get(user)] as const] : []))),
    ),
    retryLocalIndexUsers: vi.fn(() => Promise.resolve()),
  },
}));
vi.mock('@/organisms/AvatarWithFallback/AvatarWithFallback', () => ({ AvatarWithFallback: () => null }));
vi.mock('../useNow', () => ({ useNow: () => Date.UTC(2026, 11, 1, 12) }));
const toggleMute = vi.hoisted(() => vi.fn((_user: string, _muted: boolean) => Promise.resolve(true)));
vi.mock('@/hooks/useMuteUser/useMuteUser', () => ({
  useMuteUser: () => ({ toggleMute, isUserLoading: () => false }),
}));
const toggleFollow = vi.hoisted(() => vi.fn((_user: string, _following: boolean) => Promise.resolve(true)));
vi.mock('@/hooks/useFollowUser/useFollowUser', () => ({
  useFollowUser: () => ({ toggleFollow, isUserLoading: () => false }),
}));
const copied = vi.hoisted(() => vi.fn((_text: string) => Promise.resolve(true)));
vi.mock('@/hooks/useCopyToClipboard/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copyToClipboard: copied }),
}));
vi.mock('@/molecules/Toaster/toast', () => ({ toast: vi.fn() }));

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
  held: { complete: false, sinceMs: Date.UTC(2026, 10, 1, 12), held: false },
  ...overrides,
});

const replyOf = (postId: string, content: string, createdAtMs: number): SocialPost => ({
  author: 'viewer',
  postId,
  editId: postId,
  createdAtMs,
  editedAtMs: null,
  data: {
    type: 'post',
    postId,
    editId: postId,
    kind: 'note',
    content,
    parent: { kind: 'post', author: 'ghost', postId: 'theirs' },
    embed: null,
    mentions: [],
    attachments: [],
    lock: null,
  },
});

const statusOf = (overrides: Partial<IndexerStatus> = {}): IndexerStatus =>
  indexerStatusOf({
    seed: 'viewer',
    lastSyncAt: NOW,
    asOf: NOW,
    relays: [
      { relay: 'https://relay-one', refusing: false, nextAt: null },
      { relay: 'https://relay-two', refusing: false, nextAt: null },
    ],
    ...overrides,
  });

/** Shows the people as the reading tab reports them now. */
function show(missing: MissingUser[]) {
  fake.missing = missing;
  fake.status = statusOf({ missingUsers: missing.length, unresolvedUsers: missing.map(({ user }) => user) });
}

const people = () => screen.getAllByTestId('network-missing-person');
const person = (user: string) => people().find((row) => row.getAttribute('data-user') === user) as HTMLElement;

describe('NetworkMissingPage', () => {
  beforeEach(() => {
    process.env.PUBKY_RUNTIME_INDEXER_SOURCES = 'local';
    resetRuntimeConfigForTests();
    fake.ties = new Map();
    fake.names = new Map([
      ['ana', 'Ana'],
      ['ben', 'Ben'],
      ['ghost', 'Ghost'],
    ]);
    vi.clearAllMocks();
  });

  afterEach(() => {
    delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
    resetRuntimeConfigForTests();
  });

  it('says so when this tab reads no network', () => {
    fake.status = null;
    fake.missing = [];
    render(<NetworkMissingPage />);

    expect(screen.getByTestId('network-missing-page')).toHaveTextContent('This tab is not reading your network.');
  });

  it('says everyone could be read once nobody is missing, with a way back to Network', () => {
    show([]);
    render(<NetworkMissingPage />);

    expect(screen.getByTestId('network-missing-page')).toHaveTextContent(
      'Everyone in your network could be read in the last sync, just now.',
    );
    expect(screen.getByTestId('network-missing-back')).toHaveAttribute('href', '/settings/network');
    expect(screen.queryByTestId('network-missing-person')).toBeNull();
  });

  it('groups people by cause, the lasting causes first, each group saying what happens next and what can be done', () => {
    show([
      missingOf('down', { reason: 'homeserverFailing', homeserver: 'hs-down', retryAt: null }),
      missingOf('ghost'),
      missingOf('refused', { reason: 'lookupRefused', retryAt: null }),
    ]);
    render(<NetworkMissingPage />);

    const groups = screen.getAllByTestId('network-missing-group');
    expect(groups.map((group) => group.getAttribute('data-cause'))).toEqual([
      'noRecord',
      'homeserverDown',
      'checkFailed',
    ]);
    expect(groups[0]).toHaveTextContent('No record of where their data lives');
    expect(groups[0]).toHaveTextContent('at least every 6 hours');
    expect(groups[0]).toHaveTextContent('signing in to a Pubky app');
    expect(screen.getByTestId('network-missing-page')).toHaveTextContent(
      '3 people in your network could not be read in the last sync.',
    );
    expect(screen.getByTestId('network-missing-page').textContent).not.toMatch(/pkarr|indexer|nexus|every minute/i);
    // Several people start folded, each still saying who they are to the account
    expect(screen.queryByTestId('network-missing-tries')).toBeNull();
  });

  it('leads each person with who follows them and the newest interaction, and opens on the facts behind it', () => {
    fake.ties = new Map([
      [
        'ghost',
        tiesOf({
          followed: true,
          followedAtMs: Date.UTC(2026, 2, 3, 12),
          followers: ['ana', 'ben', 'cy'],
          replies: [
            replyOf('r4', 'Fourth', NOW - DAY),
            replyOf('r3', 'Third', NOW - 2 * DAY),
            replyOf('r2', 'Second', NOW - 3 * DAY),
            replyOf('r1', 'First', NOW - 4 * DAY),
          ],
          tags: [
            { label: 'friend', atMs: NOW - 5 * DAY, postId: null },
            { label: 'rust', atMs: NOW - 6 * DAY, postId: 'p1' },
          ],
          last: { kind: 'reply', atMs: NOW - DAY },
        }),
      ],
      ['stray', tiesOf({ followers: ['ana'] })],
    ]);
    show([missingOf('stray'), missingOf('ghost')]);
    render(<NetworkMissingPage />);

    expect(people().map((row) => row.getAttribute('data-user'))).toEqual(['ghost', 'stray']);
    const ghost = person('ghost');
    expect(within(ghost).getByTestId('network-missing-name')).toHaveTextContent('Ghost');
    expect(within(ghost).getByTestId('network-missing-tie')).toHaveTextContent(
      'You and 3 people in your network follow them',
    );
    expect(within(ghost).getByTestId('network-missing-last')).toHaveTextContent('You replied to them yesterday');
    expect(within(person('stray')).getByTestId('network-missing-last')).toHaveTextContent(
      'No replies, shares, mentions or tags from you on this device since Nov 1, 2026',
    );

    fireEvent.click(within(ghost).getByTestId('network-missing-person-toggle'));

    const details = within(ghost).getByTestId('network-missing-details');
    expect(within(details).getByTestId('network-missing-follow')).toHaveTextContent('You followed them on Mar 3, 2026');
    expect(within(details).getByTestId('network-missing-followers')).toHaveTextContent(
      'Followed by Ana, Ben and 1 other in your network',
    );
    expect(within(details).getByRole('link', { name: 'Ana' })).toHaveAttribute('href', '/profile/ana');
    const replies = within(details).getByTestId('network-missing-replies');
    expect(replies).toHaveTextContent('You replied to them 4 times');
    expect(
      within(replies)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/post/viewer/r4', '/post/viewer/r3', '/post/viewer/r2']);
    fireEvent.click(within(replies).getByRole('button', { name: 'Show all 4' }));
    expect(within(replies).getAllByRole('link')).toHaveLength(4);
    expect(within(details).getByTestId('network-missing-profile-tags')).toHaveTextContent(
      'You tagged their profile friend',
    );
    expect(within(details).getByTestId('network-missing-post-tag')).toHaveTextContent('You tagged their post rust');
    expect(within(details).getByTestId('network-missing-tries')).toHaveTextContent(
      'Last looked up 5 minutes ago. Next lookup in 25 minutes.',
    );
    expect(within(details).getByTestId('network-missing-source')).toHaveTextContent(
      'None of the 2 lookup relays this device asks has a record for them.',
    );
  });

  it('opens a lone person at once, and tries them, or everyone, again', () => {
    fake.ties = new Map([['ghost', tiesOf({ followed: true })]]);
    show([missingOf('ghost')]);
    render(<NetworkMissingPage />);

    expect(screen.getByTestId('network-missing-details')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try Ghost again' }));
    expect(IndexerController.retryLocalIndexUsers).toHaveBeenCalledWith(['ghost']);
    fireEvent.click(screen.getByTestId('network-missing-retry-all'));
    expect(IndexerController.retryLocalIndexUsers).toHaveBeenLastCalledWith(['ghost']);
    fireEvent.click(screen.getByTestId('network-missing-copy'));
    expect(copied).toHaveBeenCalledWith('pubkyghost');
    expect(screen.getByTestId('network-missing-profile')).toHaveAttribute('href', '/profile/ghost');
  });

  it('unfollows with the app’s write and says whether they stay in the network through others', async () => {
    fake.ties = new Map([['ghost', tiesOf({ followed: true, followers: ['ana'] })]]);
    show([missingOf('ghost')]);
    render(<NetworkMissingPage />);

    fireEvent.click(screen.getByTestId('network-missing-follow-toggle'));

    expect(toggleFollow).toHaveBeenCalledWith('ghost', true);
    expect(
      await screen.findByText('You unfollowed them. They stay in your network while Ana follows them.'),
    ).toBeTruthy();
    expect(screen.getByTestId('network-missing-follow-toggle')).toHaveTextContent('Follow again');
  });

  it('mutes with the app’s write, keeps the person on the page to undo it once the list leaves them out', async () => {
    fake.ties = new Map([['ghost', tiesOf()]]);
    show([missingOf('ghost'), missingOf('other')]);
    render(<NetworkMissingPage />);
    fireEvent.click(within(person('ghost')).getByTestId('network-missing-person-toggle'));

    await act(async () => {
      fireEvent.click(within(person('ghost')).getByTestId('network-missing-mute'));
    });
    expect(toggleMute).toHaveBeenCalledWith('ghost', false);

    // The index leaves a muted person out of who is missing at once.
    show([missingOf('other')]);
    act(() => {
      for (const listener of fake.statusListeners) listener();
    });
    const muted = await screen.findByTestId('network-missing-muted', {}, { timeout: 2000 });
    expect(muted).toHaveTextContent('Ghost');
    expect(people().map((row) => row.getAttribute('data-user'))).toEqual(['other']);

    await act(async () => {
      fireEvent.click(within(muted).getByRole('button', { name: 'Unmute Ghost' }));
    });
    expect(toggleMute).toHaveBeenLastCalledWith('ghost', true);
    expect(screen.queryByTestId('network-missing-muted')).toBeNull();
    expect(screen.getByTestId('network-missing-muted-link')).toHaveAttribute('href', '/settings/muted-users');
  });

  it('says what a homeserver not answering last did, and leaves the account’s own entry to its own card', () => {
    fake.status = statusOf({
      missingUsers: 2,
      seedMissing: missingOf('viewer', { reason: 'homeserverFailing', homeserver: 'hs-own' }),
    });
    fake.missing = [
      missingOf('viewer', { reason: 'homeserverFailing', homeserver: 'hs-own' }),
      missingOf('down', { reason: 'homeserverFailing', homeserver: 'hs-down', retryAt: NOW + 3 * MINUTE }),
    ];
    render(<NetworkMissingPage />);

    expect(people().map((row) => row.getAttribute('data-user'))).toEqual(['down']);
    expect(screen.getByTestId('network-missing-page')).toHaveTextContent('Your own data');
    expect(screen.getByTestId('network-missing-details')).toHaveTextContent(
      'Last tried 5 minutes ago. Next try in 3 minutes.',
    );
    expect(screen.getByTestId('network-missing-source')).toHaveTextContent(
      'Their homeserver has not answered since this app opened.',
    );
  });
});
