import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnrichedPostDetails } from '@/application/moderation/moderation.types';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { PostLinkEmbeds } from '@/molecules/PostLinkEmbeds/PostLinkEmbeds';
import { PostInputLinkEmbed } from './PostInputLinkEmbed';

/**
 * The composer's embed when the embedded link is a post of this app: the real render path runs end to
 * end (PostInputLinkEmbed → PostLinkEmbeds → the InApp provider → PostPreviewCard → PostContentBase
 * and PostInlineTagsActions → PostActionsBar). Only IO is replaced: the post's row, tags, counts and
 * save targets, auth, navigation and the Reply and Repost dialogs.
 */

const mocks = vi.hoisted(() => ({
  navigateToPost: vi.fn(),
  posts: new Map<string, unknown>(),
}));

vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/home',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({
    isAuthenticated: true,
    isWaiting: false,
    requireAuth: (action: () => unknown) => action(),
    waitForAuth: async () => true,
  }),
}));
vi.mock('@/hooks/usePostDetails/usePostDetails', () => ({
  usePostDetails: (postId: string) => ({ postDetails: mocks.posts.get(postId) ?? null, isLoading: false }),
}));
vi.mock('@/hooks/useRepostInfo/useRepostInfo', () => ({
  useRepostInfo: () => ({
    originalPostId: null,
    embedUrl: null,
    isRepost: false,
    isReply: false,
    repostAuthorId: null,
    isCurrentUserRepost: false,
    isLoading: false,
    hasError: false,
  }),
}));
vi.mock('@/hooks/usePostNavigation/usePostNavigation', () => ({
  usePostNavigation: () => ({
    getPostHref: (postId: string) => `/post/${postId}`,
    navigateToPost: mocks.navigateToPost,
  }),
}));
vi.mock('@/hooks/useTtlSubscription/useTtlSubscription', () => ({
  useTtlSubscription: () => ({ ref: () => {}, isVisible: true }),
}));
vi.mock('@/hooks/usePostReplyRepostDialogs/usePostReplyRepostDialogs', () => ({
  usePostReplyRepostDialogs: () => ({
    openReplyDialog: vi.fn(),
    openRepostDialog: vi.fn(),
    dialogs: <div data-testid="quoted-post-dialogs" />,
  }),
}));
vi.mock('@/hooks/usePostTags/usePostTags', () => ({
  usePostTags: () => ({
    tags: [{ label: 'quoted', taggers: [], taggers_count: 1, relationship: false }],
    count: 1,
    isLoading: false,
    isLoadingMore: false,
    hasMore: false,
    loadMore: vi.fn(),
    handleTagAdd: vi.fn(),
    handleTagToggle: vi.fn(),
  }),
}));
vi.mock('@/hooks/usePostCounts/usePostCounts', () => ({
  usePostCounts: () => ({ postCounts: { tags: 1, unique_tags: 1, replies: 4, reposts: 0 }, isLoading: false }),
}));
vi.mock('@/hooks/usePostSaveTargets/usePostSaveTargets', async () => {
  const { idlePostSaveTargets } = await import('@/test/mocks/usePostSaveTargets');
  return { usePostSaveTargets: () => idlePostSaveTargets };
});
vi.mock('@/hooks/useEnrichedTags/useEnrichedTags', () => ({
  useEnrichedTags: (tags: unknown[]) => ({ enrichedTags: tags, isLoading: false }),
}));
vi.mock('@/hooks/useAttachmentsMetadata/useAttachmentsMetadata', () => ({
  useAttachmentsMetadata: () => ({ files: [], isLoading: false }),
}));
vi.mock('@/hooks/useLockFile/useLockFile', () => ({ useLockFile: () => ({ lockFile: null, price: null }) }));
vi.mock('@/hooks/useIsMobile/useIsMobile', () => ({ useIsMobile: () => false }));
vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (selector: (state: { currentUserPubky: string }) => unknown) =>
    selector({ currentUserPubky: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo' }),
}));
// Db-backed author row and the ⋯ menu's own reads; not what is tested here.
vi.mock('@/organisms/PostHeader/PostHeader', () => ({ PostHeader: () => null }));
vi.mock('@/organisms/PostMenuActions/PostMenuActions', () => ({
  PostMenuActions: ({ trigger }: { trigger: ReactElement }) => trigger,
}));

const AUTHOR = '3jubjyq4fkh4dq38exrpuo8we6xta8a6rhxnjjzyoo7j4r3f4rjo';
const POST_ID = '0034QUOTED001';
const QUOTED = `${AUTHOR}:${POST_ID}`;
// jsdom serves the tests from a localhost origin: an in-app link is built from it.
const POST_LINK = `${window.location.origin}/post/${AUTHOR}/${POST_ID}`;

const QUOTED_POST: EnrichedPostDetails = {
  id: QUOTED,
  content: 'The post the draft links to #bitcoin',
  indexed_at: 1,
  kind: 'short',
  uri: `pubky://${AUTHOR}/pub/social/v1/posts/${POST_ID}`,
  attachments: null,
  is_moderated: false,
  is_blurred: false,
};

const show = (ui: ReactElement) => render(ui, { wrapper: TooltipProvider });
const quoteCard = () => {
  const cards = document.querySelectorAll<HTMLElement>('[data-cy="post-preview-card"]');
  expect(cards).toHaveLength(1);
  return cards[0];
};
const actionButton = (id: string) => document.querySelector(`[data-cy="post-${id}-btn"]`);

describe('PostInputLinkEmbed with a link to a post of this app', () => {
  beforeEach(() => {
    mocks.navigateToPost.mockClear();
    mocks.posts.clear();
    mocks.posts.set(QUOTED, QUOTED_POST);
  });

  it('quotes the post as a plain surface: no action row, no dialogs, no way to its page', () => {
    show(<PostInputLinkEmbed url={POST_LINK} onRemove={vi.fn()} />);

    const card = quoteCard();
    expect(within(card).getByText(/The post the draft links to/)).toBeInTheDocument();
    for (const id of ['tag', 'reply', 'repost', 'more']) expect(actionButton(id), id).toBeNull();
    expect(screen.queryByTestId('quoted-post-dialogs')).not.toBeInTheDocument();
    // Its tags still show, read-only.
    expect(within(card).getByText('quoted')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Add new tag' })).not.toBeInTheDocument();
    // Nothing in it is a link: not the card, not a "View original post" link, not its hashtag.
    expect(card).not.toHaveAttribute('role');
    expect(card).not.toHaveAttribute('tabindex');
    expect(card).not.toHaveClass('cursor-pointer');
    expect(within(card).queryByRole('link')).not.toBeInTheDocument();
  });

  it('does not leave the post being written on a click or a key on the quoted post', () => {
    show(<PostInputLinkEmbed url={POST_LINK} onRemove={vi.fn()} />);

    const card = quoteCard();
    fireEvent.click(card);
    fireEvent.click(within(card).getByText(/The post the draft links to/));
    fireEvent.keyDown(card, { key: 'Enter' });
    fireEvent.keyDown(card, { key: ' ' });

    expect(mocks.navigateToPost).not.toHaveBeenCalled();
  });

  it('keeps the action row and the way to the post where the same link is shown in a post', () => {
    show(<PostLinkEmbeds url={POST_LINK} />);

    const card = quoteCard();
    for (const id of ['tag', 'reply', 'repost', 'more']) expect(actionButton(id), id).not.toBeNull();
    expect(screen.getByTestId('quoted-post-dialogs')).toBeInTheDocument();
    expect(screen.getByTestId('post-preview-link')).toHaveAttribute('href', `/post/${QUOTED}`);

    fireEvent.click(card);

    expect(mocks.navigateToPost).toHaveBeenCalledWith(QUOTED);
  });
});
