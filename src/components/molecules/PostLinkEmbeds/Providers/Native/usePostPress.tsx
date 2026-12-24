'use client';

import { type ReactNode, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import type { UseResourceModerationResult } from '@/hooks/useResourceModeration/useResourceModeration.types';
import { prefetchXPost } from '@/hooks/useXPost/useXPost';
import { getCardPreviewImageUrl, getResourceImageUrl } from '@/libs/image/resourceImage';
import { getHttpUrl, getResourceLinks } from '@/molecules/ResourceCard/ResourceCard.utils';
import {
  getResourcePost,
  hasNetworkLook,
  hasPostVideo,
  showsPostFromCard,
} from '@/molecules/ResourceCard/ResourcePost';
import { getPostVideoSession } from '@/molecules/ResourceCard/ResourcePost.utils';
import type { TPostPreviewImage } from '@/molecules/ResourceCard/usePostPreviewImage';
import { XPostPlayer } from '@/molecules/ResourceCard/XPostVideo';
import { useForgetPressOnBlur } from '@/molecules/ResourceMediaBlurred/ResourceMediaBlurred';
import {
  ResourceMediaGate,
  useResourceMediaModeration,
} from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { ModeratedPlayOnPill, PlayOnPillPlaceholder } from '@/molecules/ResourcePlayer/ResourcePlayerControls';
import { ResourcePostPress } from '@/molecules/ResourcePlayer/ResourcePostPress';
import type { PostActionSurface } from '@/organisms/PostActionsBar/PostActionButton';
import { getXPostVideo } from '@/pipes/x-post/x-post';
import type { TPinakesCardView } from '@/services/pinakes/pinakes.types';
import type { EmbedResourceKind } from '../Provider.types';
import { getLinkServiceName, getShowPostLabel } from './nativeEmbed.utils';

interface UsePostPressOptions {
  /** The link's platform embed: an X post, or a video the card player has no player for (the pill only). */
  kind: EmbedResourceKind;
  /** The post's link preview image (`usePostPreviewImage`), read once by the caller: its card player takes it too. */
  postPreview: TPostPreviewImage;
  /** Our card shows (not the link's own preview): the post, or its press, is inside it. */
  inCard: boolean;
  /**
   * Nothing to press here: a card player's own controls stand there, a post is being written, or the
   * viewer removed the platform from Players. A press made before is forgotten: what it opened does not
   * load again by itself once there is something to press again.
   */
  blocked?: boolean;
  /** The platform could not show its embed (a deleted post): nothing to press any more. */
  failed: boolean;
  /** The platform says it cannot show its embed; the press has closed. */
  onFailed: () => void;
  /** `false` while the card shows something else in the embed's place (its switch's Card): a press opens nothing. */
  canOpen?: boolean;
  /** What the pill sits on (`ResourceActions`' `surface`). */
  surface?: PostActionSurface;
  /**
   * The resource's moderation, which holds the pill (`ModeratedPlayOnPill`: its place while the tags are
   * read, a pill that only reveals the media while moderated); without it, the one of the scope above.
   */
  moderation?: UseResourceModerationResult;
  /** The platform's own embed, loaded only by the press; `onError` when the platform cannot show it. */
  renderEmbed: (options: { onError: () => void }) => ReactNode;
}

/**
 * The press of a platform's post (or of a video the card player cannot play) on our card, one choice
 * for a post's embed (`NativeEmbedResource`), a link in a post's text (`PostLinkEmbeds`) and the
 * resource page (`ResourceDetails`), with nothing asked from the platform before the viewer's press:
 * - a post the card tells from its own data (`isPostFromCard`) shows as a post at once, in its
 *   network's look, with nothing to press (a video in it plays on its still's press); while the link
 *   preview of a post without such a look, which may name a video, is read, the pill's place is held;
 * - a post the card cannot tell, without a video (`pressInCard`), has the press inside the card
 *   (`ResourcePostPress`), the post loading in its place;
 * - a post with a video, or a video, has the pill ("Play on <site>", "Show on <site>"), which loads
 *   the platform's embed inside the card and closes it again. Reaching for the pill starts reading an
 *   X post (`prefetchXPost`), so its video is known by the press. The pill is held by the resource's moderation
 *   (`ModeratedPlayOnPill`), and what it opens waits behind its blurred place (`ResourceMediaGate`).
 *
 * What a press opens is an X post's video in the app's own player, else the platform's embed
 * (`XPostPlayer` over `renderEmbed`). An embed the platform cannot show closes and leaves the card
 * with nothing to press (`onFailed`).
 *
 * @param card - The card shown, or `null` (no card: nothing to press here)
 * @param link - The link as written
 * @returns `pill` for the header or the action row (or its held place), `player` for the card's body
 *   (the press, or what the pill opened), `isOpen` while the platform's embed shows
 */
export function usePostPress(
  card: TPinakesCardView | null,
  link: string,
  {
    kind,
    postPreview,
    inCard,
    blocked = false,
    failed,
    onFailed,
    canOpen = true,
    surface,
    moderation,
    renderEmbed,
  }: UsePostPressOptions,
) {
  const embedText = useTranslations('NativeEmbed');
  const postText = useTranslations('ResourcePost');
  const [isPressed, setIsPressed] = useState(false);
  const scoped = useResourceMediaModeration();
  const isPost = kind === 'post';
  // An X post shows its video by its link preview's still (`hasPostVideo`).
  const hasVideo = card !== null && hasPostVideo(card, postPreview.image);
  // A post our card can tell from its own data (author, text, date) shows at once, as a post, with
  // nothing asked from its site.
  const isPostFromCard = isPost && inCard && card !== null && showsPostFromCard(card, postPreview.image);
  const canPress = card !== null && !blocked && !failed && !isPostFromCard;
  // A press does not outlive its place: with nothing to press here (`blocked`: the platform removed from
  // Players, a card player standing there) it is forgotten, so nothing loads from the platform again
  // without a new press once the pill is back. Set while rendering, as `useCardPlayer` lets go of a
  // removed player: the render that follows has nothing left to forget.
  if (blocked && isPressed) setIsPressed(false);
  // Nor does it outlive a blur: revealed, the post or video waits for a new press.
  useForgetPressOnBlur((moderation ?? scoped).status, () => setIsPressed(false));
  // A post our card cannot tell, without a video: no pill; the press inside the card loads the post in
  // its place (`ResourcePostPress`).
  const pressInCard = isPost && inCard && canPress && !hasVideo;
  const hasPill = canPress && !pressInCard;
  const isOpen = isPressed && canOpen && (hasPill || pressInCard);
  const siteName = card ? getResourceLinks(card, link).siteName : null;
  // The video's still for the media session, on the app's image route (the session takes no other address):
  // the link preview's, read only for a card with no image of its own (`usePostPreviewImage`), else the card's.
  const still = card
    ? (getCardPreviewImageUrl(card.uri, postPreview.image) ?? getResourceImageUrl(card.uri, getHttpUrl(card.image)))
    : null;

  const pill =
    // Its place is held only where the pill is expected: not for a post in its network's look, whose `post`
    // names its media (a video in it plays from its still; one only the preview names gets its pill late).
    isPostFromCard && postPreview.pending && !blocked && !failed && !(card && hasNetworkLook(getResourcePost(card))) ? (
      <PlayOnPillPlaceholder uri={link} surface={surface} />
    ) : hasPill ? (
      <ModeratedPlayOnPill
        moderation={moderation ?? scoped}
        uri={link}
        isOpen={isPressed}
        label={getShowPostLabel(
          siteName ?? getLinkServiceName(link),
          isPressed,
          kind === 'video' || hasVideo,
          embedText,
        )}
        aria-expanded={isPressed}
        surface={surface}
        // Reaching for it starts reading the post, so its video is known by the press.
        onPointerDown={() => prefetchXPost(link)}
        onFocus={() => prefetchXPost(link)}
        onClick={() => setIsPressed(!isPressed)}
        data-testid="show-embed"
      />
    ) : undefined;

  // An embed the platform cannot show closes: the card stays, with nothing to press.
  const onError = () => {
    setIsPressed(false);
    onFailed();
  };
  const embed = isOpen ? (
    <Container overrideDefaults className="min-w-0" data-testid="native-embed-body">
      {/* An X post's video the app's server read plays in the app's player, else the site's post shows;
          a moderated one waits for a tap. */}
      <ResourceMediaGate className="aspect-video w-full">
        <XPostPlayer
          link={link}
          src={getXPostVideo(card)}
          fallback={() => renderEmbed({ onError })}
          mediaSession={getPostVideoSession(card ? getResourcePost(card) : null, still, siteName, postText)}
        />
      </ResourceMediaGate>
    </Container>
  ) : undefined;
  const player = pressInCard ? (
    <ResourcePostPress
      link={link}
      siteName={siteName ?? getLinkServiceName(link)}
      isOpen={isOpen}
      onOpenChange={setIsPressed}
    >
      {embed}
    </ResourcePostPress>
  ) : (
    embed
  );

  return { isPostFromCard, pressInCard, isOpen, pill, player, close: () => setIsPressed(false) };
}
