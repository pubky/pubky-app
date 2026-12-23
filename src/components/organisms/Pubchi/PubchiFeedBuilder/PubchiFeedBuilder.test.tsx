import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { StreamPostsController } from '@/controllers/stream/posts/posts';
import { AuthErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import type { FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import { mockRingSession } from '@/test-utils/pubky';
import { PubchiFeedBuilder, type PubchiFeedBuilderProps } from './PubchiFeedBuilder';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const navigation = vi.hoisted(() => ({ pathname: '/home', replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn(), replace: navigation.replace }),
}));
vi.mock('@/molecules/Toaster/toast', () => ({ toast: vi.fn() }));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ waitForAuth: async () => true }),
}));
vi.mock('@/hooks/useTagSuggestions/useTagSuggestions', () => ({
  useTagSuggestions: () => ({ suggestions: [] }),
}));

const proposal: FeedProposalV2 = {
  schema: 'pubchi-feed-proposal',
  version: 2,
  bot: OWNER,
  owner: OWNER,
  generated_at: 1,
  mode: 'create',
  target_feed_id: null,
  feed: {
    name: 'Builders',
    icon: 'rss',
    feed: { reach: 'following', sort: 'recent', layout: 'columns', tags: ['bitcoin'] },
  },
  mapping: { status: 'exact', unmapped: [] },
  warnings: [],
  installed_user_feed_id: null,
};

const feed: FeedModelSchema = {
  id: 'feed-1',
  name: 'Builders',
  icon: 'rss',
  tags: ['bitcoin'],
  domain_tags: [],
  reach: 'following',
  sort: 'recent',
  content: null,
  layout: 'columns',
  created_at: 1,
  updated_at: 1,
};

function renderBuilder(props: Partial<PubchiFeedBuilderProps> = {}) {
  const onOpenChange = vi.fn();
  const onInterpret = vi.fn(async () => {});
  render(
    <TooltipProvider>
      <PubchiFeedBuilder open tier="assisted" onOpenChange={onOpenChange} onInterpret={onInterpret} {...props} />
    </TooltipProvider>,
  );
  return { onOpenChange, onInterpret };
}

async function save(name: string) {
  await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name }));
}

describe('PubchiFeedBuilder', () => {
  beforeAll(() => {
    // The browser functions behind Radix Select that jsdom does not have.
    Element.prototype.hasPointerCapture = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
  });

  beforeEach(() => {
    navigation.pathname = '/home';
    navigation.replace.mockReset();
    vi.mocked(toast).mockReset();
    useAuthStore.setState({ currentUserPubky: OWNER, session: mockRingSession(['/:rw'], OWNER) });
    vi.spyOn(PubchiController, 'commitApplyFeed').mockResolvedValue({ feed, provenanceSaved: true });
    vi.spyOn(StreamPostsController, 'getLocalStream').mockResolvedValue(null);
  });

  it('saves an interpreted feed with its proposal', async () => {
    const { onOpenChange } = renderBuilder({ proposal });
    await save('Apply feed');
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(PubchiController.commitApplyFeed).toHaveBeenCalledExactlyOnceWith({
      params: {
        name: 'Builders',
        icon: 'rss',
        tags: ['bitcoin'],
        domain_tags: [],
        reach: 'following',
        sort: 'recent',
        content: null,
        layout: 'columns',
      },
      proposal,
    });
    expect(toast).toHaveBeenCalledExactlyOnceWith({ title: 'Feed created' });
  });

  it('shows wishes the service could not map as notices that never block saving', async () => {
    renderBuilder({
      proposal: {
        ...proposal,
        feed: { ...proposal.feed, icon: '', feed: { ...proposal.feed.feed, reach: 'followers' } },
        mapping: {
          status: 'adjusted',
          unmapped: [
            { request: 'likes', reason: 'likes_unavailable' },
            { request: 'my followers', reason: 'followers_not_authorable' },
            {
              request: 'unknown content',
              reason: 'unknown_content',
              suggestion: 'Omit content to include all content.',
            },
            { request: 'only on Mondays', reason: 'ambiguous', suggestion: 'Omit content to include all content.' },
          ],
        },
      },
    });
    const notices = screen.getByTestId('pubchi-feed-notices');
    expect(notices).toHaveTextContent("Feeds can't filter by likes. The closest order is Popularity or Recent.");
    expect(notices).toHaveTextContent("Your followers can't be the audience of a feed, so All is selected.");
    expect(notices).toHaveTextContent(
      "Pubchi wasn't sure which kind of posts you want. Check the Content filter above.",
    );
    expect(notices).toHaveTextContent("Pubchi wasn't sure about this: only on Mondays. Check the filters above.");
    expect(notices).not.toHaveTextContent('Omit content');
    await save('Apply feed');
    await waitFor(() =>
      expect(PubchiController.commitApplyFeed).toHaveBeenCalledWith(
        expect.objectContaining({ params: expect.objectContaining({ reach: 'all' }) }),
      ),
    );
  });

  it('warns when the feed is saved without its Pubchi record', async () => {
    vi.mocked(PubchiController.commitApplyFeed).mockResolvedValue({ feed, provenanceSaved: false });
    const { onOpenChange } = renderBuilder({ proposal });
    await save('Apply feed');
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      variant: 'warning',
      title: "Feed saved, but it won't be listed under your Pubchi's feeds.",
    });
  });

  it.each([
    ['/feed/feed-1', 1],
    ['/home', 0],
  ])(
    'after a change that gives the feed a new address, a reader on %s is moved %i time(s)',
    async (pathname, moves) => {
      navigation.pathname = pathname;
      vi.mocked(PubchiController.commitApplyFeed).mockResolvedValue({
        feed: { ...feed, id: 'feed-2' },
        provenanceSaved: true,
      });
      const { onOpenChange } = renderBuilder({ existingFeed: feed });
      await save('Update feed');
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(vi.mocked(PubchiController.commitApplyFeed).mock.calls[0][0]).toEqual({
        params: expect.objectContaining({ name: 'Builders' }),
        existingFeedId: 'feed-1',
      });
      expect(navigation.replace).toHaveBeenCalledTimes(moves);
      if (moves) expect(navigation.replace).toHaveBeenCalledWith('/feed/feed-2');
      expect(toast).toHaveBeenCalledExactlyOnceWith({ title: 'Feed updated' });
    },
  );

  it('stays open and says why when the save is refused', async () => {
    vi.mocked(PubchiController.commitApplyFeed).mockRejectedValue(
      Err.validation(ValidationErrorCode.INVALID_INPUT, 'PUBCHI_READ_ONLY', {
        service: ErrorService.Pubchi,
        operation: 'commitApplyFeed',
        context: { pubchiCode: 'PUBCHI_READ_ONLY' },
      }),
    );
    const { onOpenChange } = renderBuilder({ proposal });
    await save('Apply feed');
    await waitFor(() =>
      expect(toast).toHaveBeenCalledExactlyOnceWith({
        variant: 'error',
        title: expect.stringContaining('Your Pubchi is Read-only'),
      }),
    );
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('says nothing when the account changed during the save', async () => {
    vi.mocked(PubchiController.commitApplyFeed).mockResolvedValue({ feed: null, provenanceSaved: false });
    const { onOpenChange } = renderBuilder({ proposal });
    await save('Apply feed');
    await waitFor(() => expect(PubchiController.commitApplyFeed).toHaveBeenCalledOnce());
    expect(toast).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('stays open and says the feed was not saved when the homeserver refuses the write', async () => {
    vi.mocked(PubchiController.commitApplyFeed).mockRejectedValue(
      Err.auth(AuthErrorCode.FORBIDDEN, 'Forbidden', {
        service: ErrorService.Homeserver,
        operation: 'putBlob',
        context: { statusCode: 403 },
      }),
    );
    const { onOpenChange } = renderBuilder({ proposal });
    await save('Apply feed');
    await waitFor(() =>
      expect(toast).toHaveBeenCalledExactlyOnceWith({
        variant: 'error',
        title: "Couldn't save the feed. Try again.",
      }),
    );
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('shows a Read-only user the proposal without a save button', () => {
    renderBuilder({ proposal, tier: 'read-only' });
    expect(screen.getByTestId('feed-name-input')).toHaveValue('Builders');
    expect(screen.queryByTestId('save-feed-button')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change its permission level' })).toHaveAttribute(
      'href',
      '/settings/pubchi#tier',
    );
  });

  it('cannot save while the permission level is unknown', async () => {
    renderBuilder({ proposal, tier: undefined });
    await waitFor(() => expect(screen.getByTestId('save-feed-button')).toBeDisabled());
    expect(screen.queryByTestId('pubchi-read-only-notice')).not.toBeInTheDocument();
  });

  it('counts saved posts for the preview without printing their ids', async () => {
    vi.mocked(StreamPostsController.getLocalStream).mockResolvedValue({ stream: ['author:post-a', 'author:post-b'] });
    renderBuilder({ proposal });
    await waitFor(() =>
      expect(screen.getByTestId('pubchi-feed-preview')).toHaveTextContent('2 saved posts on this device match.'),
    );
    expect(screen.queryByText(/author:post/)).not.toBeInTheDocument();
  });

  it.each([
    ['none were ever loaded for these filters', null, undefined],
    ['they were loaded and there are none', { stream: [] }, 'No saved posts on this device match yet.'],
  ])('says that no post matches only when it looked: %s', async (_name, cached, text) => {
    vi.mocked(StreamPostsController.getLocalStream).mockReset().mockResolvedValue(cached);
    renderBuilder({ proposal });
    expect(screen.queryByTestId('pubchi-feed-preview')).not.toBeInTheDocument();
    await waitFor(() => expect(StreamPostsController.getLocalStream).toHaveBeenCalled());
    await act(async () => {});
    if (text) expect(screen.getByTestId('pubchi-feed-preview')).toHaveTextContent(text);
    else expect(screen.queryByTestId('pubchi-feed-preview')).not.toBeInTheDocument();
  });

  describe('a feed that cannot be saved yet', () => {
    const withFilters = (filters: Partial<FeedProposalV2['feed']['feed']>): FeedProposalV2 => ({
      ...proposal,
      feed: { ...proposal.feed, feed: { ...proposal.feed.feed, ...filters } },
    });

    it('says that a tag is missing, and stops once there is one', async () => {
      renderBuilder({ proposal: withFilters({ tags: undefined }) });
      expect(screen.getByTestId('pubchi-feed-problem')).toHaveTextContent('This feed still needs at least one tag.');
      expect(screen.getByTestId('save-feed-button')).toBeDisabled();

      const tagInput = screen.getAllByPlaceholderText(/tag/i)[0];
      fireEvent.change(tagInput, { target: { value: 'gardening' } });
      fireEvent.keyDown(tagInput, { key: 'Enter' });
      await waitFor(() => expect(screen.getByTestId('save-feed-button')).toBeEnabled());
      expect(screen.queryByTestId('pubchi-feed-problem')).not.toBeInTheDocument();
    });

    it.each(['all', 'followers'] as const)(
      'says what to change for profile tags with the audience "%s" instead of failing to save',
      async (reach) => {
        const user = userEvent.setup();
        renderBuilder({ proposal: withFilters({ tags: undefined, domain_tags: ['builder'], reach }) });
        const problem = screen.getByTestId('pubchi-feed-problem');
        expect(problem).toHaveTextContent("Profile tags don't work with this reach. Choose Tagged as to keep them");
        await act(async () => {});
        expect(screen.getByTestId('save-feed-button')).toBeDisabled();
        expect(screen.queryByText(/You can still save the feed/)).not.toBeInTheDocument();

        await user.click(within(screen.getByTestId('reach-filter-section')).getByRole('combobox'));
        await user.click(await screen.findByRole('option', { name: 'Tagged as' }));
        await save('Apply feed');
        await waitFor(() =>
          expect(PubchiController.commitApplyFeed).toHaveBeenCalledWith(
            expect.objectContaining({ params: expect.objectContaining({ reach: 'wot', domain_tags: ['builder'] }) }),
          ),
        );
      },
    );

    it('says nothing about saving to a Read-only user', () => {
      renderBuilder({ proposal: withFilters({ tags: undefined }), tier: 'read-only' });
      expect(screen.queryByTestId('pubchi-feed-problem')).not.toBeInTheDocument();
    });
  });

  it('sends the feed on screen, with changes made by hand, when an existing feed is changed', async () => {
    const { onInterpret } = renderBuilder({ existingFeed: feed, initialDescription: 'Popular first' });
    fireEvent.change(screen.getByTestId('feed-name-input'), { target: { value: 'My builders' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fill in the filters' }));
    const { id: _id, created_at: _created, updated_at: _updated, ...settings } = feed;
    expect(onInterpret).toHaveBeenCalledExactlyOnceWith('Popular first', { ...settings, name: 'My builders' });
  });

  it('locks the feed while a request runs, because the reply replaces it', () => {
    renderBuilder({ existingFeed: feed, interpreting: true });
    expect(screen.getByTestId('feed-name-input')).toBeDisabled();
    expect(screen.getByLabelText('Changes to make')).toBeDisabled();
    expect(screen.getByTestId('delete-feed-button')).toBeDisabled();
    for (const select of screen.getAllByRole('combobox')) expect(select).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Filling in…' })).toBeDisabled();
  });

  it('sends the description only when asked to', () => {
    const { onInterpret } = renderBuilder({ initialDescription: 'Posts about chess' });
    expect(screen.getByLabelText('Feed description')).toHaveValue('Posts about chess');
    expect(onInterpret).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Fill in the filters' }));
    expect(onInterpret).toHaveBeenCalledExactlyOnceWith('Posts about chess');
  });
});
