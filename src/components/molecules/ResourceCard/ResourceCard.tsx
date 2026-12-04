'use client';

import { useId, useState } from 'react';
import {
  CalendarDays,
  CircleAlert,
  CircleOff,
  Clock,
  CloudOff,
  Globe,
  type LucideProps,
  MapPin,
  Users,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { getResourceRoute } from '@/app/routes';
import { Audio } from '@/atoms/Audio/Audio';
import { Badge } from '@/atoms/Badge/Badge';
import { Button, ButtonVariant } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { cn } from '@/libs/utils/utils';
import { useIsPostPreviewNavigable } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { PinakesStatus, type TPinakesCredit } from '@/services/pinakes/pinakes.types';
import type { ResourceCard as ResourceCardMessages } from '../../../../messages/en-US.json';
import { ResourceArrowText } from './ResourceArrowText';
import { type ResourceCardProps, ResourceFamily } from './ResourceCard.types';
import {
  formatResourceDates,
  formatResourcePoint,
  getDisplayLink,
  getEpisodeShow,
  getEventStatusNote,
  getHttpUrl,
  getResourceFamily,
  getResourceLinks,
  getResourceStatus,
  getResourceTypeLabel,
  hasCoverArt,
  hasWideImage,
} from './ResourceCard.utils';
import { CARD_MUTED_TEXT, ResourceCardFrame, ResourceCardHeader } from './ResourceCardFrame';
import { ResourceCardCover, ResourceCardTypeTile } from './ResourceCardMedia';
import { ResourceChainBody, ResourceChainCopy, ResourceChainLines } from './ResourceChain';
import { getChainView } from './ResourceChain.utils';
import { ResourceCredits } from './ResourceCredits';
import { getCardAttribution, getMapDataCredit, getShownCredits } from './ResourceCredits.utils';
import { ResourceFactList } from './ResourceFactList';
import { getBlockedNote, getResourceDetailRows, getResourceSummary, isBlockedCard } from './ResourceFacts.utils';
import { getResourceTypeIcon } from './ResourceTypeIcon';
import { useCardImage } from './useCardImage';

/** A message of the `ResourceCard` catalog namespace. */
type TResourceCardKey = keyof typeof ResourceCardMessages;

/**
 * What a card that is not `ok` says about itself, as `ResourceCard` messages. Only `missing` has a documented
 * meaning (`/llms.txt`).
 */
const STATUS_NOTES: Readonly<
  Record<
    Exclude<PinakesStatus, PinakesStatus.OK>,
    { textKey: TResourceCardKey; icon: React.ComponentType<LucideProps> }
  >
> = {
  [PinakesStatus.PENDING]: { textKey: 'detailsAreStillBeingRead', icon: Clock },
  [PinakesStatus.MISSING]: { textKey: 'noLongerAvailableAtTheSource', icon: CircleOff },
  [PinakesStatus.UNREACHABLE]: { textKey: 'theSourceCouldNotBeReached', icon: CloudOff },
  [PinakesStatus.ERROR]: { textKey: 'detailsCouldNotBeRead', icon: CircleAlert },
};

/** How an event is attended, when not only in person (`attendance`), as `ResourceCard` messages. */
const ATTENDANCE_LABELS: Readonly<Record<string, TResourceCardKey>> = {
  online: 'online',
  mixed: 'onlineAndInPerson',
};

/** A large card's description longer than this is clamped on a phone, with "More". */
const LONG_DESCRIPTION_CHARS = 280;

const DETAIL_ICON_SIZE = 14;

/**
 * One card for every external resource Pinakes knows, in the frame of an embedded post: the type
 * and source on top, then the title with the card's image as a small thumbnail left of it
 * (`ResourceCardCover`; the type's icon when there is no image), a summary line of the type's facts
 * (`getResourceSummary`) and the description. An event leads with its dates, venue,
 * organizer and attendance; a recording's public preview (an audio `stream` marked `preview`)
 * plays. A sparse card fills a missing
 * description or image from a general database in its
 * group (`useResourceFallback`), then a missing title or image from the link's OpenGraph data
 * (never for a link whose site refused Pinakes' read, `isBlockedCard`: that page is a sign-in wall).
 *
 * The title opens the resource's page (in a new tab where links may not navigate), and so does a
 * click on the card outside its controls (`ResourceCardFrame`); a tap on the image opens it in the
 * post's lightbox. The header's source is the one link out (none on a `missing` card). The `large`
 * card heads the resource page, lists every fact under "Details", with one plain line in place of a
 * refused read's `blocked` fact (`getBlockedNote`),
 * and is no click-through.
 * Only `http(s)` values become links, images or audio.
 */
export function ResourceCard({ card, href, actions, size = 'default', isOnScreen = true }: ResourceCardProps) {
  const ui = useTranslations('ResourceCard');
  const factText = useTranslations('ResourceFacts');
  const chainText = useTranslations('ResourceChain');
  const typeWords = useTranslations('ResourceTypeWords');
  const lifecycleText = useTranslations('EventLifecycle');
  const locale = useLocale();
  const navigable = useIsPostPreviewNavigable();
  const [expanded, setExpanded] = useState(false);
  const [wasOnScreen, setWasOnScreen] = useState(isOnScreen);
  if (isOnScreen && !wasOnScreen) setWasOnScreen(true);

  const status = getResourceStatus(card.status);
  const isMissing = status === PinakesStatus.MISSING;
  const family = getResourceFamily(card);
  const isEvent = family === ResourceFamily.EVENT;
  const typeLabel = getResourceTypeLabel(card, typeWords);
  const { linkUrl, sourceUri, siteName } = getResourceLinks(card, href);
  const isLarge = size === 'large';
  // A `missing` card's own link is gone upstream: neither the card, its heading nor its source
  // send the viewer there.
  const titleUrl = isMissing ? null : linkUrl;
  // The title always opens the resource's page, as on the page itself; where links may not navigate
  // (the composer, a quoted post in a dialog) in a new tab, so the draft or dialog stays.
  const smallTitleUrl = getResourceRoute(card.uri);
  // So does a click on the card. The large card heads that page: its header's "Open in <site>" links
  // out, the card itself does not.
  const clickThroughUrl = isLarge ? null : smallTitleUrl;
  const titleTarget = navigable ? undefined : '_blank';
  const descriptionId = useId();
  // A feed card reads what it lacks (its group, the link's preview) once it has been on screen.
  const canFillIn = isLarge || wasOnScreen;

  // A refused read's description is Pinakes' "Blocked by the site.", not the object's: the resource
  // page's Details say it in words (`getBlockedNote`), a feed card shows its title alone.
  const description = isBlockedCard(card) ? null : card.description?.trim() || null;
  const { fallback, og, ownImageShown, usableCardImage, youTubeSrc, shownImageSrc, onShownImageError } = useCardImage(
    card,
    { canFillIn },
  );
  const title = card.name?.trim() || og?.title?.trim() || getDisplayLink(href || card.uri);
  const shownDescription = description ?? fallback.description?.value ?? null;

  // A Bitcoin or Lightning card shows its lines, with links to what it names, instead of a summary.
  const chain = getChainView(card, locale, chainText);
  const summary = chain ? null : getResourceSummary(card, locale, factText);
  // A transaction's ID in its title is shortened; the copy button and the title's tooltip have it whole.
  const shownTitle = chain?.title ?? title;
  const dates = isEvent ? formatResourceDates(card, locale) : null;
  const venue = isEvent ? card.venue?.name?.trim() || null : null;
  const organizer = isEvent ? getOrganizer(card, venue) : null;
  const attendanceKey = card.attendance?.trim().toLowerCase() ?? '';
  const attendance =
    isEvent && Object.hasOwn(ATTENDANCE_LABELS, attendanceKey) ? ui(ATTENDANCE_LABELS[attendanceKey]) : null;
  // Coordinates only for a place or event that has nothing better to say where it is.
  const point =
    family !== ResourceFamily.WEB && !venue && !summary && card.point ? formatResourcePoint(card.point) : null;
  const eventStatusNote = isEvent ? getEventStatusNote(card.event_status, lifecycleText, ui) : null;
  const statusNote = status === PinakesStatus.OK ? null : STATUS_NOTES[status];
  // OpenStreetMap is credited once, under the resource page's Sources ("Map data"), not on every
  // card; another source's credit stays on the card.
  const cardAttribution = getCardAttribution(card.attribution);
  const mapCredit = isLarge ? getMapDataCredit(card.attribution) : null;
  // A recording's public preview plays.
  const streamUrl = card.stream && card.stream.type?.startsWith('audio/') ? getHttpUrl(card.stream.url) : null;
  // An episode names its show, linked to the show's page.
  const show = getEpisodeShow(card);

  const credits = [
    ...getShownCredits(card, { imageShown: ownImageShown }),
    ...[fallback.description?.credit, usableCardImage && !ownImageShown ? fallback.image?.credit : null].filter(
      (credit): credit is TPinakesCredit => credit != null,
    ),
  ];
  const detailRows = isLarge
    ? getResourceDetailRows(card, { withDates: !isEvent }, locale, factText).filter(
        (row) => !chain?.shownFacts.includes(row.key),
      )
    : [];
  const isLongDescription = isLarge && (shownDescription?.length ?? 0) > LONG_DESCRIPTION_CHARS;
  const clampOnPhone = isLongDescription && !expanded;

  const eventDetails = (dates || venue || organizer || attendance) && (
    <>
      {dates && <ResourceDetail icon={CalendarDays} text={dates} testId="resource-card-dates" />}
      {venue && <ResourceDetail icon={MapPin} text={venue} testId="resource-card-venue" />}
      {organizer && (
        <ResourceDetail icon={Users} testId="resource-card-organizer">
          {ui.rich('byOrganizer', {
            name: organizer.name,
            organizer: (name) =>
              organizer.href ? (
                <Link href={organizer.href} overrideDefaults className="hover:text-brand hover:underline">
                  {name}
                </Link>
              ) : (
                name
              ),
          })}
        </ResourceDetail>
      )}
      {attendance && (
        <Badge variant="secondary" data-testid="resource-card-attendance">
          <Globe aria-hidden="true" />
          {attendance}
        </Badge>
      )}
    </>
  );

  // A chain card's ID is copied by a button next to its title, outside the heading's name.
  const withCopy = (heading: React.ReactNode) =>
    chain?.copy ? (
      <Container overrideDefaults className="flex min-w-0 items-start gap-1">
        {heading}
        <ResourceChainCopy copy={chain.copy} />
      </Container>
    ) : (
      heading
    );

  return (
    <ResourceCardFrame
      clickThroughUrl={clickThroughUrl}
      // The large card stands where a post stands on its page, on the post card's surface.
      className={cn(isLarge && 'bg-card text-card-foreground shadow-sm')}
      data-testid="resource-card"
      data-status={status}
      data-family={family}
      data-size={size}
    >
      <Container
        overrideDefaults
        className={cn(
          'flex min-w-0 flex-col gap-3',
          CARD_MUTED_TEXT,
          isLarge ? 'p-6' : 'p-4',
          clickThroughUrl && 'cursor-pointer',
        )}
      >
        <ResourceCardHeader typeLabel={typeLabel} sourceUri={sourceUri} href={titleUrl} siteName={siteName} />

        <Container overrideDefaults className="flex min-w-0 flex-col gap-3">
          <Container overrideDefaults className="flex min-w-0 gap-4">
            {/* Left of the text: the card's image, small, or without one the type's icon. */}
            {!shownImageSrc && <ResourceCardTypeTile typeIcon={getResourceTypeIcon(card)} isLarge={isLarge} />}
            {shownImageSrc && (
              <ResourceCardCover
                imageUrl={shownImageSrc}
                name={title}
                isLarge={isLarge}
                wideByType={hasWideImage(card)}
                square={youTubeSrc !== null && hasCoverArt(card)}
                dimmed={isMissing}
                onImageError={onShownImageError}
              />
            )}

            <Container className="min-w-0 flex-1 gap-1.5">
              {statusNote && (
                <Badge variant="secondary" data-testid="resource-card-status" className="max-w-full whitespace-normal">
                  <statusNote.icon aria-hidden="true" />
                  {ui(statusNote.textKey)}
                </Badge>
              )}
              {isLarge ? (
                withCopy(
                  <Typography
                    as="h2"
                    overrideDefaults
                    dir="auto"
                    className={cn(
                      'text-xl font-bold wrap-anywhere text-foreground sm:text-2xl',
                      isMissing && 'text-foreground/70',
                    )}
                  >
                    {/* Not a link: the header's "Open in <site>" is the one way to the same place. */}
                    <span data-testid="resource-card-title" title={shownTitle === title ? undefined : title}>
                      {shownTitle}
                    </span>
                  </Typography>,
                )
              ) : (
                <Link
                  href={smallTitleUrl}
                  target={titleTarget}
                  rel={titleTarget ? 'noopener noreferrer' : undefined}
                  overrideDefaults
                  dir="auto"
                  data-testid="resource-card-title"
                  className="line-clamp-3 text-base font-bold wrap-anywhere text-foreground hover:text-brand"
                >
                  {shownTitle}
                </Link>
              )}

              {show && (
                <Typography
                  size="sm"
                  dir="auto"
                  data-testid="resource-card-show"
                  className="font-medium text-foreground/90"
                >
                  {ui.rich('fromShow', {
                    name: show.name || getDisplayLink(show.uri),
                    show: (name) => (
                      <Link
                        href={getResourceRoute(show.uri)}
                        target={titleTarget}
                        rel={titleTarget ? 'noopener noreferrer' : undefined}
                        overrideDefaults
                        className="font-bold wrap-anywhere hover:text-brand"
                      >
                        {name}
                      </Link>
                    ),
                  })}
                </Typography>
              )}

              {summary && (
                <Typography
                  size="sm"
                  dir="auto"
                  data-testid="resource-card-summary"
                  className="line-clamp-2 font-medium wrap-anywhere text-foreground/90"
                >
                  <ResourceArrowText text={summary} />
                </Typography>
              )}

              {chain && <ResourceChainLines view={chain} isLarge={isLarge} target={titleTarget} />}

              {/* An event leads with when and where. */}
              {eventDetails}

              {shownDescription && (
                <Typography
                  size="sm"
                  dir="auto"
                  id={descriptionId}
                  data-testid="resource-card-description"
                  data-borrowed={description ? undefined : 'true'}
                  className={cn(
                    'font-normal wrap-anywhere text-muted-foreground',
                    !isLarge && 'line-clamp-2',
                    clampOnPhone && 'max-sm:line-clamp-6',
                  )}
                >
                  {shownDescription}
                </Typography>
              )}
              {isLongDescription && (
                <Button
                  type="button"
                  variant={ButtonVariant.GHOST}
                  data-testid="resource-card-more"
                  aria-expanded={expanded}
                  aria-controls={descriptionId}
                  onClick={() => setExpanded((value) => !value)}
                  className="h-auto w-fit p-0 text-sm font-medium text-foreground hover:bg-transparent hover:text-brand sm:hidden"
                >
                  {expanded ? ui('less') : ui('more')}
                </Button>
              )}

              {point && <ResourceDetail icon={MapPin} text={point} testId="resource-card-point" />}
              {eventStatusNote && (
                <ResourceDetail icon={CircleAlert} text={eventStatusNote} testId="resource-card-event-status" />
              )}
              {cardAttribution && (
                <Typography
                  size="xs"
                  data-testid="resource-card-attribution"
                  className="font-normal wrap-anywhere text-muted-foreground"
                >
                  {cardAttribution}
                </Typography>
              )}
            </Container>
          </Container>
        </Container>

        {/* A recording's public preview: the browser's own player, marked as a preview. */}
        {streamUrl && card.stream?.preview && (
          <Container overrideDefaults data-resource-controls className="flex flex-col gap-1">
            <Audio
              src={streamUrl}
              preload="none"
              data-testid="resource-card-audio"
              aria-label={ui('playTitle', { title })}
            />
            <Typography size="xs" className="font-normal text-muted-foreground">
              {ui('preview')}
            </Typography>
          </Container>
        )}

        {isLarge && chain && <ResourceChainBody view={chain} target={titleTarget} />}

        {isLarge && <ResourceFactList rows={detailRows} note={getBlockedNote(card, siteName, factText)} />}

        <ResourceCredits
          credits={mapCredit ? [...credits, mapCredit] : credits}
          variant={isLarge ? 'full' : 'compact'}
        />
      </Container>

      {actions}
    </ResourceCardFrame>
  );
}

/**
 * Who runs an event, linked when `http(s)`. Left out when it only repeats the venue or the
 * performer (a concert page names the artist as its organizer).
 */
function getOrganizer(
  card: ResourceCardProps['card'],
  venue: string | null,
): { name: string; href: string | null } | null {
  const name = card.organizer?.name?.trim();
  if (!name) return null;
  const performer = card.facts?.performer?.trim().toLowerCase();
  if (name.toLowerCase() === performer || name.toLowerCase() === venue?.toLowerCase()) return null;
  return { name, href: getHttpUrl(card.organizer?.url) };
}

function ResourceDetail({
  icon: Icon,
  text,
  testId,
  children,
}: {
  icon: React.ComponentType<LucideProps>;
  text?: string;
  testId: string;
  children?: React.ReactNode;
}) {
  return (
    <Container data-testid={testId} className="flex-row items-start gap-1.5 text-muted-foreground">
      <Icon size={DETAIL_ICON_SIZE} aria-hidden="true" className="mt-0.5 shrink-0" />
      <Typography as="span" size="sm" dir="auto" className="font-normal wrap-anywhere text-muted-foreground">
        {children ?? text}
      </Typography>
    </Container>
  );
}
