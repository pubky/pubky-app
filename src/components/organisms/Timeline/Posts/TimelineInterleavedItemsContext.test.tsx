import { render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { TimelineInterleavedItemsProvider, useTimelineEntries } from './TimelineInterleavedItemsContext';

const POSTS = ['author_a:post_a', 'author_b:post_b'];
const LINK = 'https://example.org/articles/one';
const ITEMS = ['pubky://author_a/pub/pubky.app/posts/post_a', LINK, 'pubky://author_b/pub/pubky.app/posts/post_b'];
const renderItem = (uri: string) => <span data-testid="drawn">{uri}</span>;

describe('useTimelineEntries', () => {
  it('is the posts alone, in the feed’s order, outside a provider and under an empty one', () => {
    const posts = POSTS.map((postId, index) => ({ id: postId, postId, index }));

    expect(renderHook(() => useTimelineEntries(POSTS)).result.current).toEqual(posts);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <TimelineInterleavedItemsProvider value={null}>{children}</TimelineInterleavedItemsProvider>
    );
    expect(renderHook(() => useTimelineEntries(POSTS), { wrapper }).result.current).toEqual(posts);
  });

  it('puts the provider’s other items among the posts at their saved places, drawn by the provider', () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <TimelineInterleavedItemsProvider value={{ itemUris: ITEMS, renderItem }}>
        {children}
      </TimelineInterleavedItemsProvider>
    );

    const { result } = renderHook(() => useTimelineEntries(POSTS), { wrapper });

    expect(result.current.map((entry) => entry.id)).toEqual([POSTS[0], LINK, POSTS[1]]);
    expect(result.current[0]).toEqual({ id: POSTS[0], postId: POSTS[0], index: 0 });
    expect(result.current[2]).toEqual({ id: POSTS[1], postId: POSTS[1], index: 1 });
    render(<>{result.current[1].node}</>);
    expect(screen.getByTestId('drawn')).toHaveTextContent(LINK);
  });
});
