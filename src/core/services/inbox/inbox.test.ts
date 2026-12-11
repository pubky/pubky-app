import { buildPost, buildUri } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sent: Array<{ recipient: string; inbox: string; payload?: string }> = [];
let failures = 0;

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: {
    getState: () => ({
      selectSession: () => ({
        grant: {},
        inbox: {
          send: (ping: { recipient: string; inbox: string; payload?: string }) => {
            if (failures > 0) {
              failures -= 1;
              return Promise.reject(new Error('timeout'));
            }
            sent.push(ping);
            return Promise.resolve({ acceptedAt: '', expiresAt: '' });
          },
        },
      }),
    }),
  },
}));

const { INDEX_INBOX, InboxService, PING_WINDOW_MS, pingTargetsOf } = await import('./inbox');

const ALICE = '5kjj6uydjfsg1ojd83urbsos7omkosi5pmpa13hqec4ye5okhody';
const BOB = 'ajqyiyd8gkzct4ncoqzg48tye7k5mtba7aogkh8wpuct7tjk7gny';
const CARL = '3emxro3id6h55wz7agg9j64x4wx9oxschoo1o63uhjxskac6od3y';
const DAVE = '6xek5rdncwb9uk1eih4w3qjzgt5ekqd5sbxr3shw4dd4ii9eofyy';

const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  sent.length = 0;
  failures = 0;
});

afterEach(() => {
  InboxService.reset();
  vi.useRealTimers();
});

describe('pingTargetsOf', () => {
  it('names whom a post replies to, reposts and mentions, each once and never its author', () => {
    const parent = buildPost(BOB, { content: 'hi' });
    const reposted = buildPost(CARL, { content: 'yo' });
    const reply = buildPost(DAVE, {
      content: `thanks pk:${BOB}, cc pubky${CARL} and pk:${DAVE}`,
      parent: buildUri(BOB, 'post', parent.id),
    });
    const repost = buildPost(DAVE, { content: '', embed: buildUri(CARL, 'post', reposted.id) });

    expect(pingTargetsOf(DAVE, reply).sort()).toEqual([BOB, CARL].sort());
    expect(pingTargetsOf(DAVE, repost)).toEqual([CARL]);
    expect(pingTargetsOf(DAVE, buildPost(DAVE, { content: 'just me' }))).toEqual([]);
  });
});

describe('InboxService', () => {
  const replyTo = (author: string, content = 'hi') =>
    buildPost(DAVE, { content, parent: buildUri(author, 'post', buildPost(author, { content: 'x' }).id) });

  it("pings the recipient's index inbox with the new post at once", async () => {
    const reply = replyTo(ALICE);
    InboxService.notifyCreated(DAVE, reply);
    await flush();

    expect(sent).toEqual([{ recipient: ALICE, inbox: INDEX_INBOX, payload: buildUri(DAVE, 'post', reply.id) }]);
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
    failures = 2;
    InboxService.notifyCreated(DAVE, replyTo(ALICE));
    await flush();
    expect(sent).toEqual([]);

    await vi.advanceTimersByTimeAsync(2_000 + 4_000);
    expect(sent.map(({ recipient }) => recipient)).toEqual([ALICE]);
  });
});
