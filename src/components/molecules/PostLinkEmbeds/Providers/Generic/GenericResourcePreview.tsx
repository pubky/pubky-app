'use client';

import dynamic from 'next/dynamic';
import { Container } from '@/atoms/Container/Container';
import { isPinakesConfigured } from '@/config/pinakes';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { fileNameFromUrl, inferMediaKindFromUrl } from '@/libs/file/inlineMediaKind';
import { getHttpUrl } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceCardSkeleton } from '@/molecules/ResourceCardSkeleton/ResourceCardSkeleton';
import { AnimatedHeight } from '@/molecules/ResourcePlayer/AnimatedHeight';
import type { TPinakesCardView } from '@/services/pinakes/pinakes.types';
import { GenericPreview } from './GenericPreview';

/**
 * The card, its player and its footer are drawn only with Pinakes configured, so their code loads on demand:
 * an app without Pinakes, a link straight to a file, and a page with no post that embeds a link, never fetch it.
 * The card's skeleton holds the place, as it does while the card is read: the skeleton, with the frame's header
 * it draws and the card's link helpers (`ResourceCard.utils`), stays in the first load.
 */
const ResourcePreview = dynamic(() => import('./ResourcePreview').then((module) => module.ResourcePreview), {
  loading: () => <ResourceCardSkeleton withActions />,
});

const IMAGE_FILE_EXTENSION = /\.(avif|bmp|gif|jpe?g|png|svg|webp)$/i;

/**
 * A link straight to an image, video or audio file: `GenericPreview` shows it as its file's card (the
 * file loads on its Show or Play), so such a link is not looked up as a card, and the card's code is not
 * loaded for it. The media helpers read `https:` links only, so an `http:` link (also what a link written
 * without a scheme becomes) is read as its `https:` form: only its file extension matters here.
 */
function isDirectMediaFile(url: string): boolean {
  const fileUrl = url.replace(/^http:/i, 'https:');
  const kind = inferMediaKindFromUrl(fileUrl);
  if (kind === 'video' || kind === 'audio') return true;
  const fileName = fileNameFromUrl(fileUrl);
  return fileName !== null && IMAGE_FILE_EXTENSION.test(fileName);
}

/**
 * Whether a link's preview is its card with the footer (`ResourcePreview`): with Pinakes configured, for
 * any link but one straight to a file. Else it is the link's plain `GenericPreview`.
 */
export function hasResourcePreview(url: string): boolean {
  return isPinakesConfigured() && !isDirectMediaFile(url);
}

export interface GenericResourcePreviewProps {
  url: string;
  /** A card already returned by `/v1/search`, so the preview renders without firing `by-uri`. */
  card?: TPinakesCardView | null;
  /** The composer's preview: Pinakes reads the link at once, and it previews as a post being written. */
  isComposing?: boolean;
  /**
   * A list's item (`ResourceItem`), in no post: without a card, a link the preview reads as an image, video
   * or audio file keeps the footer in its file's card (`ResourceLinkCard`'s `keepActions`). Posts never pass it.
   */
  keepActions?: boolean;
}

/**
 * The preview of the generic link a post embeds, as an external resource inside the post (a link that
 * is only in the post's text keeps `GenericPreview`, see `Generic.renderEmbed`): its Pinakes card when Pinakes
 * has one, else the link's own preview in the same frame (`ResourceLinkCard`), both closed by the
 * post's own footer (`ResourceActions`: tags, actions and a ⋯ menu that copies the link and the
 * title), which reads the link's tags once the card is first on screen, on the link to act on (the
 * link as written, folded) with the card's link and its other spellings read along (`getResourceTarget`): every
 * spelling's tags, replies and saves show as one. A card on other services too (`also_on`) lists
 * them in the ⋯ menu under "Also on". A card that is pending or failed and has no name says less
 * than the link's own preview, and a failed read, or one slower than `PINAKES_SLOW_READ_MS` until it
 * is read (on demand included), is treated like an unknown link (no error box and no long skeleton
 * in a feed).
 *
 * Inside a quoted or reposted post (`PostPreviewCard`) the resource shows as in its own post: the
 * same card or player, with its footer. While composing, and in the Reply and Repost dialogs (a
 * post being written: `navigable` false), it previews: no card player opens and a song's player
 * never docks (`useCardPlayer`'s `preview`), while its footer tags and saves the resource before the
 * post is sent. The frame keeps its clicks and keys to itself (`ResourceCardFrame`), so they never
 * open the quoted post or reach the composer.
 *
 * Without a Pinakes origin configured no request is made and the plain `GenericPreview` renders (a
 * URI that is not web, such as `isbn:`, renders nothing); a direct media file keeps it too: its file's
 * card, the file loading on its press.
 *
 * Embed or card (`useCardPlayer`): a link on a service with a player (a Spotify track or artist
 * page) shows that service's player as the app draws it, in the resource frame (`ResourceEmbedFrame`);
 * a generic link Pinakes knows on such services (a MusicBrainz or Wikipedia page) shows our card.
 * Either has the embed/card switch in its header when there is a choice (Card, then the services),
 * and no Play on in its action row; in a post, the composer and a collection alike. Nothing loads
 * from the service until the viewer's press on the drawing or pick in the switch, which loads its
 * player in place; it never docks in a post being written.
 *
 * A link Pinakes does not know yet in a post indexed in the last few minutes (`RecentPostContext`),
 * or a card Pinakes is still reading, is read again while the preview is on screen
 * (`usePinakesCard`'s `recheck`), and its card replaces the link's own preview in the
 * same box once Pinakes has read it, with no loading state in between. In the composer, Pinakes is
 * asked to read such a link right away (`resolve`) instead of re-reading it, so the published post
 * shows its card at once, and still has its own re-reads if Pinakes had not read it yet. While that
 * read is in flight, the composer's preview and the published post's show the skeleton (at most
 * `PINAKES_SLOW_READ_MS`). Outside the composer the box grows smoothly to the card (`AnimatedHeight`).
 *
 * A resource the moderator tagged shows its media blurred until a tap, with no player loaded; while its
 * tags are read, nothing of its media (`ResourcePreview`: `useResourceLinkModeration` on the footer's link
 * and spellings, the footer's one read, `ResourceModerationProvider`, `useCardPlayer`'s `held`).
 */
export function GenericResourcePreview(props: GenericResourcePreviewProps) {
  const { ref, isVisible } = useViewportObserver({ rootMargin: '0px' });
  // Without Pinakes, and for a file link: the link's plain preview (a URI that is not web has none), the
  // card's split (`ResourcePreview`) never loaded.
  const plain = getHttpUrl(props.url) ? <GenericPreview url={props.url} /> : null;
  const preview = hasResourcePreview(props.url) ? <ResourcePreview {...props} isOnScreen={isVisible} /> : plain;
  return (
    <Container overrideDefaults ref={ref} className="min-w-0" data-testid="resource-preview">
      {/* The composer measures and snaps its own height as its content grows; elsewhere the box grows smoothly
          when the card replaces the link's own preview, or a player opens. */}
      {props.isComposing ? preview : <AnimatedHeight>{preview}</AnimatedHeight>}
    </Container>
  );
}
