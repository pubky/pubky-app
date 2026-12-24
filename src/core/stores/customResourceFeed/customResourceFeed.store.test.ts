import { beforeEach, describe, expect, it } from 'vitest';
import { useCustomResourceFeedStore } from './customResourceFeed.store';

describe('useCustomResourceFeedStore', () => {
  beforeEach(() => {
    useCustomResourceFeedStore.getState().reset();
  });

  it('starts with no feed written or ready', () => {
    expect(useCustomResourceFeedStore.getState()).toMatchObject({ readyFeedId: null, pending: null, savedParams: [] });
  });

  it('keeps the parameters the open feed saved from write and ready, and reset forgets them', () => {
    const { write, ready, reset } = useCustomResourceFeedStore.getState();
    write('feed-1', 'kind=event&when=week', ['kind', 'when']);
    expect(useCustomResourceFeedStore.getState().savedParams).toEqual(['kind', 'when']);
    ready('feed-1', ['kind', 'when']);
    expect(useCustomResourceFeedStore.getState().savedParams).toEqual(['kind', 'when']);
    // Another feed with nothing saved
    ready('feed-2');
    expect(useCustomResourceFeedStore.getState().savedParams).toEqual([]);

    write('feed-1', 'kind=event', ['kind']);
    reset();
    expect(useCustomResourceFeedStore.getState().savedParams).toEqual([]);
  });

  it('keeps the ready feed’s own sort until another feed is written or the page is left', () => {
    const { write, ready, reset } = useCustomResourceFeedStore.getState();
    expect(useCustomResourceFeedStore.getState().readyFeedSort).toBeNull();
    ready('feed-1', [], 'popularity');
    expect(useCustomResourceFeedStore.getState().readyFeedSort).toBe('popularity');
    // None given: none kept from the feed before
    ready('feed-2');
    expect(useCustomResourceFeedStore.getState().readyFeedSort).toBeNull();

    ready('feed-1', [], 'recent');
    write('feed-2', 'when=week');
    expect(useCustomResourceFeedStore.getState().readyFeedSort).toBeNull();
    ready('feed-2', ['when'], 'popularity');
    reset();
    expect(useCustomResourceFeedStore.getState().readyFeedSort).toBeNull();
  });

  it('keeps what else the ready feed saved outside the URL until another feed is written or the page is left', () => {
    const { write, ready, reset } = useCustomResourceFeedStore.getState();
    expect(useCustomResourceFeedStore.getState().readyFeedSource).toBeNull();
    const source = {
      reach: 'friends',
      types: ['Book', 'Event'],
      filters: { rows: 'links' },
      search: 'rows=links',
    } as const;
    ready('feed-1', [], 'recent', source);
    expect(useCustomResourceFeedStore.getState().readyFeedSource).toEqual(source);
    // None given: none kept from the feed before
    ready('feed-2');
    expect(useCustomResourceFeedStore.getState().readyFeedSource).toBeNull();

    ready('feed-1', [], 'recent', source);
    write('feed-2', 'when=week');
    expect(useCustomResourceFeedStore.getState().readyFeedSource).toBeNull();
    ready('feed-2', ['when'], 'popularity', { ...source, reach: 'all' });
    reset();
    expect(useCustomResourceFeedStore.getState().readyFeedSource).toBeNull();
  });

  it('holds a written feed as pending, not ready, until it is ready', () => {
    const { write, ready } = useCustomResourceFeedStore.getState();
    write('feed-1', 'when=week');
    expect(useCustomResourceFeedStore.getState()).toMatchObject({
      readyFeedId: null,
      pending: { feedId: 'feed-1', search: 'when=week' },
    });

    ready('feed-1');
    expect(useCustomResourceFeedStore.getState()).toMatchObject({ readyFeedId: 'feed-1', pending: null });
  });

  it('writing another feed takes the ready one back, and reset forgets both', () => {
    const { write, ready, reset } = useCustomResourceFeedStore.getState();
    ready('feed-1');
    write('feed-2', 'near=47.37%2C8.54');
    expect(useCustomResourceFeedStore.getState().readyFeedId).toBeNull();

    reset();
    expect(useCustomResourceFeedStore.getState()).toMatchObject({ readyFeedId: null, pending: null });
  });
});
