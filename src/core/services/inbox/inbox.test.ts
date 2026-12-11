import type { OutgoingPing } from '@synonymdev/pubky';
import { buildPost, buildUri } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_INDEX_INBOX_PATH } from '@/config/app-files';
import { AuthErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { withFrozenSpecClock } from '@/test-utils/spec-clock';
import { InboxService, PING_WINDOW_MS, pingTargetsOf } from './inbox';

const ALICE = fakeOwner(1);
const BOB = fakeOwner(2);
const CARL = fakeOwner(3);
const DAVE = fakeOwner(4);

const sent: OutgoingPing[] = [];
/** What the next sends do before one goes out: `fail` a network error, `end` the session ended. */
let outcomes: Array<'fail' | 'end'> = [];

const sender = vi.fn(async (ping: OutgoingPing) => {
  const outcome = outcomes.shift();
  if (outcome === 'fail') throw new Error('timeout');
  if (outcome === 'end') {
    throw Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session ended.', {
      service: ErrorService.Homeserver,
      operation: 'sendInboxPing',
    });
  }
  sent.push(ping);
});

const flush = () => vi.advanceTimersByTimeAsync(0);

withFrozenSpecClock();

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HomeserverService, 'inboxSender').mockReturnValue(sender);
  sent.length = 0;
  outcomes = [];
});

afterEach(() => {
  InboxService.reset();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const postBy = (author: string, content: string) => buildPost(author, { content });
const replyTo = (author: string, content = 'hi') =>
  buildPost(DAVE, { content, parent: buildUri(author, 'post', postBy(author, 'x').id) });

describe('pingTargetsOf', () => {
  it('names whom a post replies to, reposts and mentions, each once and never its author', () => {
    const reply = buildPost(DAVE, {
      content: `thanks pk:${BOB}, cc pubky${CARL} and pk:${DAVE}`,
      parent: buildUri(BOB, 'post', postBy(BOB, 'hi').id),
    });
    const repost = buildPost(DAVE, { content: '', embed: buildUri(CARL, 'post', postBy(CARL, 'yo').id) });

    expect(pingTargetsOf(DAVE, reply).sort()).toEqual([BOB, CARL].sort());
    expect(pingTargetsOf(DAVE, repost)).toEqual([CARL]);
    expect(pingTargetsOf(DAVE, postBy(DAVE, 'just me'))).toEqual([]);
  });
});

describe('InboxService', () => {
  it("pings the recipient's index inbox with the new post at once", async () => {
    const reply = replyTo(ALICE);
    InboxService.notifyCreated(DAVE, reply);
    await flush();

    expect(sent).toEqual([
      { recipient: ALICE, inbox: APP_INDEX_INBOX_PATH, payload: buildUri(DAVE, 'post', reply.id) },
    ]);
  });

  it('sends one ping per recipient a window, the newest post at its end', async () => {
    InboxService.notifyCreated(DAVE, replyTo(ALICE, 'one'));
    await flush();
    InboxService.notifyCreated(DAVE, replyTo(ALICE, 'two'));
    const third = replyTo(ALICE, 'three');
    InboxService.notifyCreated(DAVE, third);
    InboxService.notifyCreated(DAVE, replyTo(BOB));
    await flush();
    expect(sent.map(({ recipient }) => recipient)).toEqual([ALICE, BOB]);

    await vi.advanceTimersByTimeAsync(PING_WINDOW_MS);
    expect(sent.map(({ recipient }) => recipient)).toEqual([ALICE, BOB, ALICE]);
    expect(sent[2].payload).toBe(buildUri(DAVE, 'post', third.id));

    // A quiet window sends nothing; the next post goes at once.
    await vi.advanceTimersByTimeAsync(2 * PING_WINDOW_MS);
    expect(sent).toHaveLength(3);
    InboxService.notifyCreated(DAVE, replyTo(ALICE));
    await flush();
    expect(sent).toHaveLength(4);
  });

  it('tries a failed ping again with backoff', async () => {
    outcomes = ['fail', 'fail'];
    InboxService.notifyCreated(DAVE, replyTo(ALICE));
    await flush();
    expect(sent).toEqual([]);

    await vi.advanceTimersByTimeAsync(2_000 + 4_000);
    expect(sent.map(({ recipient }) => recipient)).toEqual([ALICE]);
  });

  it('drops a ping once its session ended, and tries it no more', async () => {
    outcomes = ['end'];
    InboxService.notifyCreated(DAVE, replyTo(ALICE));
    await vi.advanceTimersByTimeAsync(PING_WINDOW_MS);

    expect(sent).toEqual([]);
    expect(sender).toHaveBeenCalledTimes(1);
  });

  it('sends nothing without a grant session', async () => {
    vi.mocked(HomeserverService.inboxSender).mockReturnValue(null);
    InboxService.notifyCreated(DAVE, replyTo(ALICE));
    await flush();

    expect(sender).not.toHaveBeenCalled();
  });

  it('never throws, the post being written by then', () => {
    vi.mocked(HomeserverService.inboxSender).mockImplementation(() => {
      throw new Error('no store');
    });

    expect(() => InboxService.notifyCreated(DAVE, replyTo(ALICE))).not.toThrow();
  });

  it('stops every window and retry at sign-out', async () => {
    outcomes = ['fail'];
    InboxService.notifyCreated(DAVE, replyTo(ALICE));
    InboxService.notifyCreated(DAVE, replyTo(BOB));
    await flush();
    InboxService.notifyCreated(DAVE, replyTo(BOB, 'again'));

    InboxService.reset();
    await vi.advanceTimersByTimeAsync(2 * PING_WINDOW_MS);

    // Bob's first ping went out before the sign-out; Alice's retry and Bob's waiting post did not.
    expect(sent.map(({ recipient }) => recipient)).toEqual([BOB]);
  });
});
