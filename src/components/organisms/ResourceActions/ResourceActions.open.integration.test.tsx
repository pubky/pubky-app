import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GenericResourcePreview } from '@/molecules/PostLinkEmbeds/Providers/Generic/GenericResourcePreview';
import { NativeEmbedResource } from '@/molecules/PostLinkEmbeds/Providers/Native/NativeEmbedResource';
import { ResourceItem } from '@/molecules/ResourceCard/ResourceItem';
import { ResourceDetails } from '@/organisms/ResourceDetails/ResourceDetails';
import articleFixture from '@/services/pinakes/fixtures/by-uri.article.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';

/**
 * What the viewer opened from a link's footer (a dialog, a menu) while the link was still being read, through
 * the real cards: the card that takes the place of the skeleton, or of the link's own preview, leaves it open.
 */
const mocks = vi.hoisted(() => ({
  configured: false,
  card: { data: undefined, isLoading: false, isError: false } as {
    data: unknown;
    isLoading: boolean;
    isError: boolean;
  },
  og: { metadata: null, isLoading: true, error: null } as { metadata: unknown; isLoading: boolean; error: unknown },
}));

// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/bookmarks' }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => mocks.configured,
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({
  usePinakesCard: (uri: string | null) => (uri ? mocks.card : { data: null, isLoading: false, isError: false }),
}));
vi.mock('@/hooks/usePinakesGroup/usePinakesGroup', () => ({
  usePinakesGroup: () => ({ data: null, isLoading: false, isError: false }),
}));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({ useOgMetadata: () => mocks.og }));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
}));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ isAuthenticated: true, requireAuth: (action: () => unknown) => action() }),
}));
vi.mock('@/hooks/useIsMobile/useIsMobile', () => ({ useIsMobile: () => false }));
vi.mock('@/hooks/useResourceCounts/useResourceCounts', () => ({ useResourceCounts: () => undefined }));
vi.mock('@/hooks/useOtherLinkTags/useOtherLinkTags', () => ({
  useOtherLinkTags: () => ({ reads: [], isLoading: false }),
}));
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({
  useResourceTags: () => ({
    tags: [],
    isLoading: false,
    isError: false,
    isAtReadLimit: false,
    addTag: vi.fn(),
    toggleTag: vi.fn(),
  }),
}));
// What was typed as a tag stays in its field, as in the real bar
vi.mock('./ResourceTagBar', () => ({ ResourceTagBar: () => <input aria-label="Tag" /> }));
vi.mock('@/hooks/useResourceBookmark/useResourceBookmark', () => ({
  useResourceBookmark: () => ({ isBookmarked: true, unsure: [], isLoading: false, isToggling: false, toggle: vi.fn() }),
}));
vi.mock('@/hooks/useResourceSaveTargets/useResourceSaveTargets', () => ({
  useResourceSaveTargets: () => ({
    collections: [],
    unsure: [],
    isCollectionsLoading: false,
    isCreatingCollection: false,
    hasMoreCollections: false,
    isCollectionsLoadingMore: false,
    loadMoreCollections: vi.fn(),
    toggleCollection: vi.fn(),
    createCollectionWithItem: vi.fn(),
  }),
}));
// The composers are a plain field here: whether it stays, with what was typed, is what matters.
vi.mock('@/organisms/DialogReply/DialogReply', () => ({
  DialogReply: ({
    resourceUri,
    onOpenChangeAction,
  }: {
    resourceUri: string;
    onOpenChangeAction: (open: boolean) => void;
  }) => (
    <div role="dialog" aria-label="Reply" data-uri={resourceUri}>
      <textarea />
      <button type="button" onClick={() => onOpenChangeAction(false)}>
        Close
      </button>
    </div>
  ),
}));
vi.mock('@/organisms/DialogNewPost/DialogNewPost', () => ({
  DialogNewPost: ({
    initialContent,
    onOpenChangeAction,
  }: {
    initialContent: string;
    onOpenChangeAction: (open: boolean) => void;
  }) => (
    <div role="dialog" aria-label="Post" data-uri={initialContent}>
      <textarea />
      <button type="button" onClick={() => onOpenChangeAction(false)}>
        Close
      </button>
    </div>
  ),
}));
vi.mock('@/organisms/ResourceDetails/ResourceReplies', () => ({ ResourceReplies: () => null }));

const LINK = 'https://en.wikipedia.org/wiki/Bitcoin';
const ARTICLE: TPinakesResourceDetail = articleFixture;
const VIDEO: TPinakesResourceDetail = videoFixture;
const REPLIES = {
  replyIds: [],
  totalCount: 0,
  replyCount: 0,
  hasMore: false,
  showAll: false,
  isExpandingAll: false,
  expandAll: async () => {},
  addReply: () => {},
};

const NOT_READ = { metadata: null, isLoading: true, error: null };
const PAGE = { metadata: { url: LINK, title: 'Bitcoin', image: null, type: 'website' }, isLoading: false, error: null };
const IMAGE_FILE = { metadata: { ...PAGE.metadata, title: null, type: 'image' }, isLoading: false, error: null };
/** Pinakes is asked to read a link it did not know. */
const READING = { data: null, isLoading: false, isError: false, isResolving: true };
const UNKNOWN = { data: null, isLoading: false, isError: false };
const KNOWN = { data: ARTICLE, isLoading: false, isError: false };

const details = () => <ResourceDetails uri={LINK} read={mocks.card as never} onRetry={() => {}} replies={REPLIES} />;

/** Each place a footer stands while its link is read, how its read settles, and what then stands there. */
const TRANSITIONS: [string, { setUp: () => void; ui: () => React.ReactNode; settle: () => void; shown: string }][] = [
  [
    'a saved link’s own preview is read',
    {
      setUp: () => Object.assign(mocks, { configured: false, og: NOT_READ }),
      ui: () => <ResourceItem uri={LINK} />,
      settle: () => Object.assign(mocks, { og: PAGE }),
      shown: 'resource-link-card',
    },
  ],
  [
    'a saved link turns out to be an image file',
    {
      setUp: () => Object.assign(mocks, { configured: false, og: NOT_READ }),
      ui: () => <ResourceItem uri={LINK} />,
      settle: () => Object.assign(mocks, { og: IMAGE_FILE }),
      shown: 'show-image',
    },
  ],
  [
    'a saved link’s own preview is read before its slow card',
    {
      setUp: () => Object.assign(mocks, { configured: true, og: NOT_READ, card: UNKNOWN }),
      ui: () => <GenericResourcePreview url={LINK} keepActions />,
      settle: () => Object.assign(mocks, { og: PAGE }),
      shown: 'resource-link-card',
    },
  ],
  [
    'a Pinakes card takes the place of a post’s link preview',
    {
      setUp: () => Object.assign(mocks, { configured: true, og: PAGE, card: UNKNOWN }),
      ui: () => <GenericResourcePreview url={LINK} />,
      settle: () => Object.assign(mocks, { card: KNOWN }),
      shown: 'resource-card',
    },
  ],
  [
    'the player of a video’s card takes the place of its link preview',
    {
      setUp: () => Object.assign(mocks, { configured: true, og: PAGE, card: UNKNOWN }),
      ui: () => <NativeEmbedResource url={VIDEO.uri} kind="video" renderEmbed={() => null} />,
      settle: () => Object.assign(mocks, { card: { data: VIDEO, isLoading: false, isError: false } }),
      shown: 'resource-embed-frame',
    },
  ],
  [
    'the resource page reads the link’s own preview',
    {
      setUp: () => Object.assign(mocks, { configured: true, og: NOT_READ, card: UNKNOWN }),
      ui: details,
      settle: () => Object.assign(mocks, { og: PAGE }),
      shown: 'resource-link-card',
    },
  ],
  [
    'the resource page reads the link’s card',
    {
      setUp: () => Object.assign(mocks, { configured: true, og: PAGE, card: READING }),
      ui: details,
      settle: () => Object.assign(mocks, { card: KNOWN }),
      shown: 'resource-card',
    },
  ],
];

const REPLY = /^Reply to this external resource/;
const POST = /^Post about this/;

describe('what is open in a resource’s footer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe.each(TRANSITIONS)('when %s', (_name, { setUp, ui, settle, shown }) => {
    const settleRead = (rerender: (ui: React.ReactNode) => void) => {
      expect(screen.queryByTestId(shown)).toBe(null);
      settle();
      rerender(ui());
      expect(screen.getByTestId(shown)).toBeInTheDocument();
    };

    it.each([
      ['Reply', REPLY],
      ['Post', POST],
    ])('keeps the %s dialog with what was typed', (name, button) => {
      setUp();
      const { rerender } = render(ui());
      fireEvent.click(screen.getByRole('button', { name: button }));
      const dialog = screen.getByRole('dialog', { name });
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Half a sentence' } });

      settleRead(rerender);

      expect(screen.getByRole('dialog', { name })).toBe(dialog);
      expect(within(dialog).getByRole('textbox')).toHaveValue('Half a sentence');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog', { name })).not.toBeInTheDocument();
    });

    it.each([
      ['Save', 'Save link', 'Bookmarks'],
      ['⋯', 'More options', 'Copy link'],
    ])('keeps the %s menu', async (_menu, button, item) => {
      setUp();
      const { rerender } = render(ui());
      fireEvent.pointerDown(screen.getByRole('button', { name: button }), { button: 0, ctrlKey: false });
      expect(await screen.findByRole('menuitem', { name: item })).toBeInTheDocument();

      settleRead(rerender);
      // The closing menu's focus return and the new one's first focus both run on timers
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

      expect(screen.getByRole('menuitem', { name: item })).toBeInTheDocument();
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
  });

  it('keeps a dialog’s clicks and keys from the post its link is in', () => {
    Object.assign(mocks, { configured: true, og: PAGE, card: KNOWN });
    const onPost = vi.fn();
    render(
      <div onClick={onPost} onAuxClick={onPost} onKeyDown={onPost}>
        <GenericResourcePreview url={LINK} />
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: REPLY }));
    const dialog = screen.getByRole('dialog', { name: 'Reply' });

    fireEvent.click(dialog);
    fireEvent(dialog, new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    fireEvent.keyDown(within(dialog).getByRole('textbox'), { key: 'Enter' });

    expect(onPost).not.toHaveBeenCalled();
  });

  describe.each([
    ['a post’s link', (uri: string) => <GenericResourcePreview url={uri} />],
    ['a saved link', (uri: string) => <ResourceItem uri={uri} />],
  ])('when another link takes the place of %s', (_place, ui) => {
    const OTHER = 'https://luma.com/376whqyw';
    /** To the other link, which is read first, then back. */
    const changeAndReturn = (rerender: (ui: React.ReactNode) => void, check: () => void) => {
      Object.assign(mocks, { card: READING });
      rerender(ui(OTHER));
      check();
      Object.assign(mocks, { card: UNKNOWN });
      rerender(ui(OTHER));
      check();
      rerender(ui(LINK));
      check();
    };

    beforeEach(() => {
      Object.assign(mocks, { configured: true, og: PAGE, card: UNKNOWN });
    });

    it.each([
      ['Reply', REPLY],
      ['Post', POST],
    ])('closes the %s dialog, and opens the next one on the link then shown', (name, button) => {
      const { rerender } = render(ui(LINK));
      fireEvent.click(screen.getByRole('button', { name: button }));
      expect(screen.getByRole('dialog', { name })).toHaveAttribute('data-uri', LINK);

      changeAndReturn(rerender, () => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

      rerender(ui(OTHER));
      fireEvent.click(screen.getByRole('button', { name: button }));
      expect(screen.getByRole('dialog', { name })).toHaveAttribute('data-uri', OTHER);
    });

    it.each([
      ['Save', 'Save link'],
      ['⋯', 'More options'],
    ])('closes the %s menu for good', async (_menu, button) => {
      const { rerender } = render(ui(LINK));
      fireEvent.pointerDown(screen.getByRole('button', { name: button }), { button: 0, ctrlKey: false });
      expect(await screen.findByRole('menu')).toBeInTheDocument();

      changeAndReturn(rerender, () => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    });
  });

  it.each([['a post’s link', (uri: string) => <GenericResourcePreview url={uri} />]])(
    'drops a half-typed tag when another link, already read, takes the place of %s',
    (_place, ui) => {
      Object.assign(mocks, { configured: true, og: PAGE, card: KNOWN });
      const { rerender } = render(ui(LINK));
      fireEvent.change(screen.getByLabelText('Tag'), { target: { value: 'mone' } });
      rerender(ui(LINK));
      expect(screen.getByLabelText('Tag')).toHaveValue('mone');

      rerender(ui('https://luma.com/376whqyw'));
      expect(screen.getByLabelText('Tag')).toHaveValue('');
    },
  );

  it('opens no menu on another link shown in the same place', async () => {
    Object.assign(mocks, { configured: true, og: PAGE, card: UNKNOWN });
    const { rerender } = render(<GenericResourcePreview url={LINK} />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Save link' }), { button: 0, ctrlKey: false });
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    rerender(<GenericResourcePreview url="https://luma.com/376whqyw" />);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
