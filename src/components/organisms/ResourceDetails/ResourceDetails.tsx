'use client';

import { useState } from 'react';
import { CircleAlert, Link2Off, RotateCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Link } from '@/atoms/Link/Link';
import { PageHeader } from '@/atoms/PageHeader/PageHeader';
import { Typography } from '@/atoms/Typography/Typography';
import { isPinakesConfigured } from '@/config/pinakes';
import { useEventFeed } from '@/hooks/useEventFeed/useEventFeed';
import { useOtherLinkTags } from '@/hooks/useOtherLinkTags/useOtherLinkTags';
import { usePinakesGroup } from '@/hooks/usePinakesGroup/usePinakesGroup';
import type { UsePinakesQueryResult } from '@/hooks/usePinakesQuery/usePinakesQuery.types';
import { usePubkyAppFile } from '@/hooks/usePubkyAppFile/usePubkyAppFile';
import type {
  ResourceActionDialogProps,
  TResourceMenu,
} from '@/hooks/useResourceActionDialogs/useResourceActionDialogs.types';
import { useResourceLinkModeration } from '@/hooks/useResourceModeration/useResourceLinkModeration';
import type { UseResourceModerationResult } from '@/hooks/useResourceModeration/useResourceModeration.types';
import type { UseResourceRepliesResult } from '@/hooks/useResourceReplies/useResourceReplies';
import { getPubkyAppTarget } from '@/libs/pubkyApp/pubkyAppTarget';
import { IllustratedEmptyState } from '@/molecules/IllustratedEmptyState/IllustratedEmptyState';
import { parseUrlForLinkEmbed } from '@/molecules/PostLinkEmbeds/PostLinkEmbeds.utils';
import { chooseNativeEmbed } from '@/molecules/PostLinkEmbeds/Providers/Native/nativeEmbed.utils';
import { getNativeEmbedCard } from '@/molecules/PostLinkEmbeds/Providers/Native/nativeEmbedCard.utils';
import { usePostPress } from '@/molecules/PostLinkEmbeds/Providers/Native/usePostPress';
import { ResourceCard } from '@/molecules/ResourceCard/ResourceCard';
import { ResourceFamily } from '@/molecules/ResourceCard/ResourceCard.types';
import {
  getHttpUrl,
  getResourceFamily,
  getResourceLinks,
  getResourceOwnLink,
  getResourceTagsLabel,
  getResourceTarget,
  isWritableResourceUri,
  playsInCard,
  type TResourceCardTranslator,
} from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceFileCard } from '@/molecules/ResourceCard/ResourceFileCard';
import { ResourceLinkCard } from '@/molecules/ResourceCard/ResourceLinkCard';
import { usePostPreviewImage } from '@/molecules/ResourceCard/usePostPreviewImage';
import { ResourceCardSkeleton } from '@/molecules/ResourceCardSkeleton/ResourceCardSkeleton';
import {
  ResourceMediaGate,
  ResourceModerationProvider,
  ResourceModerationScope,
} from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { useCardPlayer } from '@/molecules/ResourcePlayer/useCardPlayer';
import { DialogNewPost } from '@/organisms/DialogNewPost/DialogNewPost';
import { DialogReply } from '@/organisms/DialogReply/DialogReply';
import { ResourceActions } from '@/organisms/ResourceActions/ResourceActions';
import type { TResourceTypeWordsTranslator } from '@/pipes/resource/resource.labels';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { ResourceNearby } from './ResourceNearby';
import { getOtherLinks, getOwnLinkUris, mergeOtherLinkTags } from './ResourceOtherTags.utils';
import { ResourceReplies } from './ResourceReplies';

const EMPTY_STATE_IMAGE = '/images/post-not-found-empty-state.webp';

interface ResourceDetailsProps {
  /** The link the page is for (`?uri=`), as given; `null` when the page was opened without one. */
  uri: string | null;
  /**
   * The page's read of the link's card (`usePinakesCard(uri)`), shared with its sidebar cards;
   * `isResolving` while Pinakes is asked to read a link it did not know.
   */
  read: UsePinakesQueryResult<TPinakesResourceDetail> & { isResolving?: boolean };
  /** Reads the card again (the page remounts its read: a failed read is not cached). */
  onRetry: () => void;
  /** The page's read of the link's replies (`useResourceReplies`), shared with Participants. */
  replies: UseResourceRepliesResult;
}

/**
 * The resource page's body, where a post's page has the post: the heading, then the link's large
 * card with a post's footer, and under a place's card the places around it (`ResourceNearby`). Without a card (Pinakes does not know the link or is not configured),
 * the link's own preview takes its place, with the same footer; when Pinakes cannot be read, it
 * says so and offers the plain link. While Pinakes reads a link it did not know (`resolve`: until it
 * answers, up to about two minutes while a pending card settles), the loading card holds its place, as on the first read; the link's preview shows only
 * once Pinakes has refused or given up. When a card replaces the link's preview (a resolve answering),
 * the footer is a new one (its tag list closes); the thread stays when its link is the same, and so do
 * an open menu and a reply or a post being written in the page's Reply and Post about this composers.
 */
export function ResourceDetails(props: ResourceDetailsProps) {
  const ui = useTranslations('ResourceDetails');
  // A pubky.app file's page is the file's: "File" where a post's page names its author.
  const fileText = useTranslations('ResourceFileCard');
  const isFile = props.uri !== null && getPubkyAppTarget(props.uri)?.kind === 'file';
  return (
    <>
      <PageHeading label={isFile ? fileText('file') : ui('externalResource')} />
      <ResourceBody {...props} />
    </>
  );
}

function ResourceBody({ uri, read, onRetry, replies }: ResourceDetailsProps) {
  const ui = useTranslations('ResourceDetails');
  // The page's composer, opened from the footer of whichever card shows, one at a time: a reply to
  // the link, or a new post about it.
  const [composer, setComposer] = useState<{ kind: 'reply' | 'post'; uri: string } | null>(null);
  // The footer's open menu, past the card that replaces its own.
  const [openMenu, setOpenMenu] = useState<TResourceMenu | null>(null);
  const dialogs: ResourceActionDialogProps = {
    onReply: (replyUri) => setComposer({ kind: 'reply', uri: replyUri }),
    onPost: (postUri) => setComposer({ kind: 'post', uri: postUri }),
    openMenu,
    onOpenMenuChange: setOpenMenu,
  };
  const closeComposer = (open: boolean) => {
    if (!open) setComposer(null);
  };
  if (!uri) {
    return (
      <ResourceEmptyState
        icon={Link2Off}
        title={ui('noLinkToShow')}
        subtitle={ui('thisPageShowsAnExternalResourceByIts')}
        dataCy="resource-no-link"
      />
    );
  }
  const { data: card, isLoading, isError } = read;
  const pubkyApp = getPubkyAppTarget(uri);

  // The thread is on the acted-on link: the one `getResourceTarget` picks (the page's own link folded
  // without a card); none on the card's first read.
  let threadUri: string | null = getResourceTarget(null, uri).uri;
  let body: React.ReactNode;
  if (pubkyApp?.kind === 'file') {
    // The app's own file: never read from Pinakes.
    body = (
      <ResourceFile uri={uri} fileUri={pubkyApp.uri} ownerId={pubkyApp.ownerId} replies={replies} dialogs={dialogs} />
    );
  } else if (isPinakesConfigured() && isLoading) {
    threadUri = null;
    body = <ResourceLoading uri={uri} replies={replies} dialogs={dialogs} />;
  } else if (!isPinakesConfigured()) {
    // The tags and replies come from Nexus: they show without Pinakes too.
    body = <ResourceUnknown uri={uri} replies={replies} dialogs={dialogs} />;
  } else if (isError) {
    body = (
      <ResourceEmptyState
        icon={CircleAlert}
        title={ui('thisExternalResourceCouldNotBeLoaded')}
        subtitle={ui('pinakesCouldNotBeReachedTryAgainIn')}
        dataCy="resource-error"
      >
        <Container overrideDefaults className="flex flex-col items-center gap-3">
          <Button type="button" variant={ButtonVariant.SECONDARY} onClick={onRetry} data-testid="resource-retry">
            <RotateCw className="size-4 shrink-0" />
            {ui('tryAgain')}
          </Button>
          <PlainLink uri={uri} />
        </Container>
      </ResourceEmptyState>
    );
  } else if (!card) {
    // Pinakes is reading the link (`resolve`): its card may still come.
    body = read.isResolving ? (
      <ResourceLoading uri={uri} replies={replies} dialogs={dialogs} />
    ) : (
      <ResourceUnknown uri={uri} replies={replies} dialogs={dialogs} />
    );
  } else {
    // The link to act on (`getResourceTarget`: the page's own link folded, a web link of the card for an
    // identifier); its other links are its spellings.
    const target = getResourceTarget(card, uri);
    threadUri = target.uri;
    body = (
      <>
        <ResourceKnown card={card} uri={uri} target={target} replies={replies} dialogs={dialogs} />
        {/* A place's page: the places around it (nothing for any other card) */}
        <ResourceNearby card={card} />
      </>
    );
  }
  // The thread and the composers are rendered once, past the body, so a card that replaces the
  // loading card or the link's own preview (a resolve answering) keeps the thread and a half-typed
  // quick reply when its link is the same, and a reply or a post being written.
  return (
    <>
      {body}
      {threadUri && <ResourceReplies key={threadUri} uri={threadUri} replies={replies} />}
      {/* Once the thread's link is known (past the first read), so the reply joins it at once. */}
      {composer?.kind === 'reply' && threadUri && (
        <DialogReply
          resourceUri={composer.uri}
          open
          onOpenChangeAction={closeComposer}
          onReplySubmitted={replies.addReply}
        />
      )}
      {composer?.kind === 'post' && (
        <DialogNewPost open onOpenChangeAction={closeComposer} initialContent={composer.uri} />
      )}
    </>
  );
}

/**
 * The large card while it is read: what is known without it (the link as its title, a web link's
 * site, the footer on the link as written, as `ResourceUnknown` has it) and "Loading details...";
 * skeletons for the rest (the footer's too for a link the app writes only once it has a card, such
 * as `btc:`). The card or the link's preview that takes its place brings a new footer
 * (a half-typed tag starts over); the thread, an open menu and the page's composers stay.
 */
function ResourceLoading({ uri, replies, dialogs }: LinkActionsProps) {
  const ui = useTranslations('ResourceDetails');
  const cardText = useTranslations('ResourceCard');
  const typeWords = useTranslations('ResourceTypeWords');
  return (
    // A labelled section, so the name is announced (a plain `div` cannot carry one).
    <Container as="section" data-testid="resource-loading" aria-busy="true" aria-label={ui('loadingExternalResource')}>
      <ResourceCardSkeleton
        withActions
        size="large"
        link={uri}
        actions={getLinkActions({ uri, replies, dialogs }, typeWords, cardText)}
      />
    </Container>
  );
}

/**
 * The card, large, closed by a post's footer; the page puts the thread of the posts replying to the
 * acted-on link (`target.uri`) under it. The other links' tags are read once the group is read (so
 * the chips do not reorder when it arrives), for the tag bar's one list. A resource the moderator
 * tagged shows its media blurred until a tap, no player or post frame loaded before
 * (`useResourceLinkModeration` on the footer's tags, `ResourceModerationProvider`).
 */
function ResourceKnown({
  card,
  uri,
  target,
  replies,
  dialogs,
}: {
  card: TPinakesResourceDetail;
  uri: string;
  target: ReturnType<typeof getResourceTarget>;
  replies: UseResourceRepliesResult;
  dialogs: ResourceActionDialogProps;
}) {
  const cardText = useTranslations('ResourceCard');
  const typeWords = useTranslations('ResourceTypeWords');
  const actionUri = target.uri;
  // What "Post about this" and the ⋯ menu's link give, as a post's card does: a link people wrote
  // (the page's own when it is one), else the link acted on.
  const writtenUri = card.refs.includes(uri) ? uri : (card.refs[0] ?? actionUri);
  const { data: group, isLoading: isGroupLoading } = usePinakesGroup(card.group?.id);
  // The link's own spellings (the card's page among them) are its tags, never another link's.
  const ownUris = new Set([...getOwnLinkUris(card, uri, actionUri), ...target.spellings]);
  const otherLinks = card.group && isGroupLoading ? [] : getOtherLinks(card, group?.members, ownUris);
  const otherLinkTags = useOtherLinkTags(otherLinks);
  const otherTags = mergeOtherLinkTags(otherLinkTags.reads);
  // A series date's feed (its group, read above): the footer's tags switch between this date and all dates
  const {
    feed,
    isUnknown: isFeedUnknown,
    isReading: isFeedReading,
    calendarLinks,
  } = useEventFeed(getResourceFamily(card) === ResourceFamily.EVENT ? card : null, {
    links: [actionUri, ...target.spellings],
  });
  // Its media waits for the footer's tags (the same link, spellings and reads).
  const moderation = useResourceLinkModeration(actionUri, {
    spellings: target.spellings,
    spellingsByUri: true,
    own: getResourceOwnLink(card),
  });
  // An X post as a post from its card, X's own embed behind its press, as in a post (`usePostEmbed`).
  const postEmbed = usePostEmbed(card, uri, moderation);
  // Embed or card, as in a post (`useCardPlayer`): the page's own link's player (drawn until a press)
  // in place of the card's image and text, a generic link's card; the switch in the large card's
  // header. An X post's press, or its Show on, is its only source; once X cannot show it, its card is
  // generic.
  const showsPost =
    postEmbed !== null &&
    (postEmbed.isOpen || postEmbed.showPost !== undefined || postEmbed.pressInCard || postEmbed.isPostFromCard);
  const {
    embed,
    switcher,
    showsPlayer,
    player: postPress,
    renderPostEmbed: postFrame,
  } = useCardPlayer(showsPost ? null : card, uri, 'default', {
    previewImage: postEmbed?.postImage,
    held: moderation.status !== 'clear',
  });
  // A service's player in the body (its drawing until a press): a card that plays whole in our
  // player (a show's latest episodes, an episode's audio) gives way to it, as in a post's resource
  // frame; a recording's preview keeps ours.
  const ownPlayerAside = showsPlayer === true && playsInCard(card);
  const actions = (
    <ResourceActions
      uri={actionUri}
      spellings={target.spellings}
      spellingsByUri
      postUri={getPostUri(card, writtenUri)}
      collectionsCount={card.collections}
      tagsLabel={getResourceTagsLabel(card, typeWords, cardText)}
      linkUrl={getResourceLinks(card, writtenUri).linkUrl}
      title={card.name || null}
      otherTagList={otherTags}
      isOtherTagListLoading={(Boolean(card.group) && isGroupLoading) || otherLinkTags.isLoading}
      labels={card.labels}
      eventFeed={feed}
      isEventFeedUnknown={isFeedUnknown}
      isEventFeedReading={isFeedReading}
      eventCalendarLinks={calendarLinks}
      isEventDate={Boolean(card.start) && getResourceFamily(card) === ResourceFamily.EVENT}
      playOn={postEmbed?.showPost}
      size="large"
      replyCount={replies.replyCount}
      onReplySubmitted={replies.addReply}
      {...dialogs}
    />
  );
  return (
    <ResourceModerationProvider value={moderation}>
      <Container overrideDefaults data-testid="resource-details" className="min-w-0">
        <ResourceCard
          card={ownPlayerAside ? { ...card, stream: null, episodes: null } : card}
          size="large"
          actions={actions}
          renderBody={
            embed
              ? () => (
                  <>
                    {/* The player shows the title; the page keeps it as its heading for screen readers. */}
                    <Typography as="h2" overrideDefaults className="sr-only">
                      {card.name?.trim() || uri}
                    </Typography>
                    {embed}
                  </>
                )
              : postEmbed?.inCard
                ? undefined
                : postEmbed?.renderBody
          }
          isBodyReplaced={postEmbed?.isOpen && !postEmbed.inCard}
          headerControl={switcher}
          // An X post's embed loads inside the card, as does the post frame of a post the card cannot
          // tell (its press).
          player={postEmbed?.inCard ? postEmbed.embedInCard : postPress}
          asPost
          renderPostEmbed={postEmbed?.renderPostEmbed ?? postFrame}
        />
      </Container>
    </ResourceModerationProvider>
  );
}

/**
 * An X post (a provider whose `resourceKind` is `post`) on the large card, chosen as in a post
 * (`chooseNativeEmbed`), with nothing asked from X before the viewer's press: a post the card tells
 * shows as a post from its data (`showsPostFromCard`), with nothing to press; one it cannot tell has
 * the press inside the card, under its text (`ResourcePostPress`), which loads the post in its place
 * (`embedInCard`); one with a video keeps "Play on <site>", which loads the post inside the card the
 * same way. With no card to show (Pinakes still reading it, or no name and no post its look draws:
 * `getNativeEmbedCard`), X's embed is the body once Show on is pressed (`renderBody`). A post X cannot show
 * leaves our card without the pill. `null` for any other link. The pill is held by the resource's
 * `moderation`, read above the page's `ResourceModerationProvider`: while blurred it only reveals, nothing
 * read from X.
 */
function usePostEmbed(card: TPinakesResourceDetail, uri: string, moderation: UseResourceModerationResult) {
  const [failed, setFailed] = useState(false);
  const found = [uri, card.uri]
    .map((link) => parseUrlForLinkEmbed(link, false))
    .find(({ provider }) => provider?.resourceKind === 'post');
  // An X post shows its video by its link preview's still (`hasPostVideo`): read as the card reads it.
  const postPreview = usePostPreviewImage(card, Boolean(found?.embed));
  const postImage = postPreview.image;
  const choice = chooseNativeEmbed({ hasCard: getNativeEmbedCard(card) !== null, embedFailed: failed });
  // The post loads inside our card, under its text.
  const inCard = choice === 'card';
  const renderEmbed = ({ onError }: { onError: () => void }) =>
    found?.embed && found.provider
      ? found.provider.renderEmbed(found.embed, { isPostEmbed: true, onEmbedError: onError, fill: true })
      : null;
  // The one choice a post's card makes too (`usePostPress`), on the page's surface: the post from the
  // card's data, the press inside the card, or the card player's pill; X's embed shows only once pressed
  // (with no card to show instead, Pinakes still reading it or no name and no post its look draws, it waits for
  // Show on).
  const press = usePostPress(card, uri, {
    kind: 'post',
    postPreview,
    inCard,
    blocked: !found?.embed,
    failed,
    onFailed: () => setFailed(true),
    surface: 'default',
    moderation,
    renderEmbed,
  });
  if (!found?.embed || !found.provider) return null;

  // Only while the embed shows: otherwise the card's own body.
  const renderBody = press.isOpen
    ? () => (
        <>
          {/* The embed shows the post's text; the page keeps it as its heading for screen readers. */}
          <Typography as="h2" overrideDefaults className="sr-only">
            {card.name?.trim() || uri}
          </Typography>
          <Container overrideDefaults className="min-w-0" data-testid="native-embed-body">
            {/* A moderated post's frame loads only once its blurred place is tapped. */}
            <ResourceMediaGate className="aspect-video w-full">
              {renderEmbed({ onError: () => setFailed(true) })}
            </ResourceMediaGate>
          </Container>
        </>
      )
    : undefined;
  // The post's own embed, in place of its video when the app's player cannot play it (`ResourcePost`);
  // none once it failed (X cannot show the post), so the look falls back to its link out.
  const renderPostEmbed = () => (failed ? null : renderEmbed({ onError: () => setFailed(true) }));
  return {
    showPost: press.pill,
    renderBody,
    isOpen: press.isOpen,
    inCard,
    embedInCard: inCard ? press.player : undefined,
    pressInCard: press.pressInCard,
    isPostFromCard: press.isPostFromCard,
    postImage,
    renderPostEmbed,
  };
}

/**
 * A link Pinakes has no card for (it would not read it, has not yet, or is not configured): the
 * link's own preview, as a post shows such a link (`ResourceLinkCard`), large, closed by the same
 * footer as a card, on the link as written: tags and replies are Nexus', by link, and need no card.
 * A URI the app does not write (`javascript:`, junk, a link with credentials) gets no footer. The
 * page puts the posts replying to it under it.
 */
function ResourceUnknown({ uri, replies, dialogs }: LinkActionsProps) {
  const cardText = useTranslations('ResourceCard');
  const typeWords = useTranslations('ResourceTypeWords');
  const actions = getLinkActions({ uri, replies, dialogs }, typeWords, cardText);
  const target = getResourceTarget(null, uri);
  return (
    // Its preview's image waits for the footer's tags, blurred when the moderator tagged the link.
    <ResourceModerationScope uri={actions ? target.uri : null} spellings={target.spellings}>
      <Container overrideDefaults data-testid="resource-unknown" className="min-w-0">
        <ResourceLinkCard url={uri} size="large" actions={actions} />
      </Container>
    </ResourceModerationScope>
  );
}

/**
 * A pubky.app file (`getPubkyAppTarget`), large, as the file itself (`ResourceFileCard`), closed by
 * a resource's footer on its URI: Nexus keeps the file's tags as a resource's. A Pubky object takes
 * no reply (the footer's Reply is off) and has no web link to post about or copy. While its details
 * are read, the card's skeleton holds the place with the footer; a file Nexus does not know shows
 * "File" as its title, with its owner and the footer.
 */
function ResourceFile({
  uri,
  fileUri,
  ownerId,
  replies,
  dialogs,
}: LinkActionsProps & { fileUri: string; ownerId: string }) {
  const ui = useTranslations('ResourceDetails');
  const fileText = useTranslations('ResourceFileCard');
  const { file, isLoading } = usePubkyAppFile(fileUri);
  const actions = (
    <ResourceActions
      uri={uri}
      postUri={null}
      tagsLabel={fileText('tagsOnThisFile')}
      linkUrl={null}
      title={file?.name || null}
      size="large"
      replyCount={replies.replyCount}
      onReplySubmitted={replies.addReply}
      {...dialogs}
    />
  );
  if (isLoading) {
    return (
      <Container as="section" data-testid="resource-loading" aria-busy="true" aria-label={ui('loadingFile')}>
        <ResourceCardSkeleton withActions size="large" actions={actions} />
      </Container>
    );
  }
  return (
    <Container overrideDefaults data-testid="resource-file" className="min-w-0">
      <ResourceFileCard uri={uri} ownerId={ownerId} file={file} size="large" actions={actions} />
    </Container>
  );
}

interface LinkActionsProps {
  uri: string;
  replies: UseResourceRepliesResult;
  dialogs: ResourceActionDialogProps;
}

/**
 * The footer on the link as written, with no card (folded as with one, `getResourceTarget`, its own
 * spelling read along); none for a URI the app does not write.
 */
function getLinkActions(
  { uri, replies, dialogs }: LinkActionsProps,
  typeWords: TResourceTypeWordsTranslator,
  cardText: TResourceCardTranslator,
) {
  const target = getResourceTarget(null, uri);
  if (!isWritableResourceUri(target.uri)) return undefined;
  // A link that is not web (`isbn:`, `geo:`) has no web address to post about or copy.
  const linkUrl = getHttpUrl(uri);
  return (
    <ResourceActions
      uri={target.uri}
      spellings={target.spellings}
      postUri={linkUrl}
      tagsLabel={getResourceTagsLabel(null, typeWords, cardText)}
      linkUrl={linkUrl}
      size="large"
      replyCount={replies.replyCount}
      onReplySubmitted={replies.addReply}
      {...dialogs}
    />
  );
}

/**
 * The web link "Post about this" puts in the composer, which shows a card only for `http(s)`: the
 * acted-on link, else the first web link of the card, its refs and its Also on entries; `null` for
 * a resource known only by other schemes (`isbn:`, `doi:`, ...).
 */
function getPostUri(card: TPinakesResourceDetail, actionUri: string): string | null {
  const candidates = [actionUri, card.uri, ...card.refs, ...card.also_on.map((entry) => entry.uri)];
  for (const candidate of candidates) {
    const href = getHttpUrl(candidate);
    if (href) return href;
  }
  return null;
}

function ResourceEmptyState(props: Omit<React.ComponentProps<typeof IllustratedEmptyState>, 'imageSrc' | 'imageAlt'>) {
  return <IllustratedEmptyState imageSrc={EMPTY_STATE_IMAGE} imageAlt="" {...props} />;
}

/**
 * The page's heading, in every state, where a post's page says "Post by <name>" (`PostPageHeader`),
 * in its size and weight: "External resource", or "File" on a pubky.app file's. The card's title
 * is the next heading.
 */
function PageHeading({ label }: { label: string }) {
  return (
    <PageHeader data-testid="resource-page-header" className="pt-0 pb-3">
      <Typography as="h1" overrideDefaults className="truncate text-2xl leading-8 font-light text-muted-foreground">
        {label}
      </Typography>
    </PageHeader>
  );
}

/** The link as written: a link out when it is `http(s)`, else text (`isbn:`, `geo:`, ...). */
function PlainLink({ uri }: { uri: string }) {
  const href = getHttpUrl(uri);
  if (!href) {
    return (
      <Typography data-testid="resource-plain-link" className="text-center wrap-anywhere text-muted-foreground">
        {uri}
      </Typography>
    );
  }
  return (
    <Link href={href} data-testid="resource-plain-link" className="text-center wrap-anywhere">
      {uri}
    </Link>
  );
}
