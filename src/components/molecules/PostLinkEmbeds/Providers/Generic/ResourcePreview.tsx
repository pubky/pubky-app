'use client';

import { useTranslations } from 'next-intl';
import { PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { useResourceActionDialogs } from '@/hooks/useResourceActionDialogs/useResourceActionDialogs';
import type { ResourceActionDialogProps } from '@/hooks/useResourceActionDialogs/useResourceActionDialogs.types';
import { useIsRecentPost } from '@/molecules/PostLinkEmbeds/RecentPostContext';
import { ResourceAlsoOn } from '@/molecules/ResourceCard/ResourceAlsoOn';
import { getMenuAlsoOn } from '@/molecules/ResourceCard/ResourceAlsoOn.utils';
import { ResourceCard } from '@/molecules/ResourceCard/ResourceCard';
import {
  getHttpUrl,
  getResourceLinks,
  getResourceStatus,
  getResourceTagsLabel,
  getResourceTarget,
} from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceLinkCard } from '@/molecules/ResourceCard/ResourceLinkCard';
import { ResourceCardSkeleton } from '@/molecules/ResourceCardSkeleton/ResourceCardSkeleton';
import { ResourceActions } from '@/organisms/ResourceActions/ResourceActions';
import { PinakesStatus, type TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import type { GenericResourcePreviewProps } from './GenericResourcePreview';
import { useSlowRead } from './useSlowRead';

/**
 * A card with neither details nor a name says less than the link's own preview: a `pending` or
 * `error` card without a name shows the link's preview instead. A `missing` or `unreachable` card
 * is still shown, since it tells the viewer something about the link.
 */
function hasNothingToShow(card: TPinakesResourceDetail): boolean {
  const status = getResourceStatus(card.status);
  return !card.name && (status === PinakesStatus.PENDING || status === PinakesStatus.ERROR);
}

/**
 * What `GenericResourcePreview` shows with Pinakes configured, inside its box: the link's card or
 * the link's own preview, with the post's footer. In its own file so its code (the card, the
 * footer) loads on demand. Never rendered without Pinakes, nor for a link straight to a file: those
 * keep the plain `GenericPreview` there. What is open in the footer is held here, past the card that
 * takes the preview's place (`useResourceActionDialogs`).
 */
export function ResourcePreview(props: GenericResourcePreviewProps & { isOnScreen: boolean }) {
  const { actionProps, dialogs } = useResourceActionDialogs(props.url);
  return (
    <>
      <ResourcePreviewCard {...props} actionProps={actionProps} />
      {dialogs}
    </>
  );
}

function ResourcePreviewCard({
  url,
  isComposing = false,
  keepActions = false,
  isOnScreen,
  actionProps,
}: GenericResourcePreviewProps & { isOnScreen: boolean; actionProps: ResourceActionDialogProps }) {
  const cardText = useTranslations('ResourceCard');
  const typeWords = useTranslations('ResourceTypeWords');
  // The composer has Pinakes read the link (`resolve`) and never re-reads it: a link's re-reads are
  // once per page load, kept for the post once it is published. A link Pinakes does not know is
  // re-read only in a post indexed in the last few minutes (`recent`).
  const isRecent = useIsRecentPost();
  const {
    data: card,
    isLoading,
    isResolving,
  } = usePinakesCard(url, {
    recheck: isOnScreen && !isComposing,
    recent: isRecent,
    resolve: isComposing,
  });
  // While Pinakes reads a link it did not know (the composer's resolve, which a post just published
  // waits for too), the skeleton holds the place as for the first read.
  const isReading = isLoading || Boolean(isResolving);
  const isSlow = useSlowRead(url, isReading, PINAKES_SLOW_READ_MS);

  if (isReading && !isSlow) return <ResourceCardSkeleton withActions />;

  // A slow read gives way to the link's own preview; the card takes its place in the same box once read.
  const shownCard = card && !hasNothingToShow(card) ? card : null;
  // The ⋯ menu copies what the card links.
  const linkUrl = shownCard ? getResourceLinks(shownCard, url).linkUrl : getHttpUrl(url);
  // A card on other services too lists them in its ⋯ menu ("Also on"): one row per service, never
  // the card's own (`pickAlsoOn`).
  const alsoOn = shownCard ? getMenuAlsoOn(shownCard, url) : null;
  // The footer acts on the link `getResourceTarget` picks (the link as written, folded), card or not;
  // the card's link and its other spellings read along.
  const target = getResourceTarget(shownCard, url);
  const actions = (
    <ResourceActions
      // Another link an edit puts here gets a footer of its own, without what was typed as a tag for the first
      // one. In the composer the link changes with every key, and its footer stays.
      key={isComposing ? undefined : url}
      uri={target.uri}
      spellings={target.spellings}
      postUri={url}
      collectionsCount={card?.collections}
      tagsLabel={getResourceTagsLabel(card, typeWords, cardText)}
      linkUrl={linkUrl}
      title={shownCard?.name}
      card={shownCard}
      isOnScreen={isOnScreen}
      extraMenuContent={
        alsoOn
          ? ({ variant, closeMenu }) => <ResourceAlsoOn alsoOn={alsoOn} variant={variant} closeMenu={closeMenu} />
          : undefined
      }
      {...actionProps}
    />
  );
  if (!shownCard) return <ResourceLinkCard url={url} actions={actions} keepActions={keepActions} />;
  return <ResourceCard card={shownCard} href={url} actions={actions} isOnScreen={isOnScreen} />;
}
