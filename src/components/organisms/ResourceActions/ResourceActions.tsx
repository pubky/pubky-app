'use client';

import { type ReactNode, useId, useState } from 'react';
import { MessageCircle, Tag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { useEventFeed } from '@/hooks/useEventFeed/useEventFeed';
import { useOtherLinkTags } from '@/hooks/useOtherLinkTags/useOtherLinkTags';
import type { TMergedTag, TOtherLink } from '@/hooks/useOtherLinkTags/useOtherLinkTags.types';
import { usePinakesGroup } from '@/hooks/usePinakesGroup/usePinakesGroup';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import type {
  ResourceActionDialogProps,
  TResourceMenu,
} from '@/hooks/useResourceActionDialogs/useResourceActionDialogs.types';
import { useResourceCounts } from '@/hooks/useResourceCounts/useResourceCounts';
import { useResourceTags } from '@/hooks/useResourceTags/useResourceTags';
import { isExternalParentUri } from '@/libs/post/externalParent';
import { cn } from '@/libs/utils/utils';
import { useIsPostPreviewNavigable } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { ResourceFamily } from '@/molecules/ResourceCard/ResourceCard.types';
import { getResourceFamily } from '@/molecules/ResourceCard/ResourceCard.utils';
import { useResourceSurface } from '@/molecules/ResourceCard/ResourceSurfaceContext';
import { DialogReply } from '@/organisms/DialogReply/DialogReply';
import { PostActionButton } from '@/organisms/PostActionsBar/PostActionButton';
import {
  getOtherLinks,
  getOwnLinkUris,
  joinMergedTags,
  mergeOtherLinkTags,
} from '@/organisms/ResourceDetails/ResourceOtherTags.utils';
import {
  getEventDateLinks,
  getEventOwnLinks,
  getEventUnsureLinks,
  type TEventFeed,
} from '@/pipes/resource/resource.events';
import type { TPinakesCardView } from '@/services/pinakes/pinakes.types';
import { type ResourceExtraMenuContent, ResourceMoreMenu } from './ResourceMoreMenu';
import { ResourcePostButton } from './ResourcePostButton';
import { ResourceSavePicker } from './ResourceSavePicker';
import { ResourceTagBar } from './ResourceTagBar';
import { ResourceTagScope, type TTagScope } from './ResourceTagScope';

interface ResourceActionsProps extends ResourceActionDialogProps {
  /**
   * The external resource's link: what is bookmarked, collected, tagged and replied to, the link
   * `getResourceTarget` picks: the link as written, folded the way every writer stores it, card or
   * not; for an identifier, a web link of its card.
   */
  uri: string;
  /**
   * Other spellings of `uri` (the card's link and page, the link as written, its refs and aliases): Nexus
   * keeps each apart, so their tags, counts, bookmarks and collections are read along and shown as
   * the link's own. Writes go to `uri`; a removal goes to the spelling it is on.
   */
  spellings?: readonly string[];
  /**
   * Read the spellings' tags on a Nexus without `by_ids` too, one `by-uri` each (the resource page);
   * a card in a feed reads them only in a `by_ids` batch.
   */
  spellingsByUri?: boolean;
  /**
   * The web link "Post about this" puts in the composer, when `uri` is not one; `null` when the
   * resource has none (the button is disabled). Defaults to `uri`.
   */
  postUri?: string | null;
  /** How many public collections hold the link (Pinakes), when Nexus does not count them. */
  collectionsCount?: number | null;
  /** The page thread's reply count (`useResourceReplies`); else Nexus' count read with the tags. */
  replyCount?: number;
  /**
   * Called with a reply's id once the footer's own Reply dialog wrote it: the page's thread shows it
   * at once. Not called with `onReply`: the owner's dialog reports its replies itself.
   */
  onReplySubmitted?: (replyId: string) => void;
  /** Names what is tagged ("Tags on this video"): the tag list's name and the Tags button's tooltip. */
  tagsLabel: string;
  /** The link's web address (`getResourceLinks().linkUrl`) for the ⋯ menu; `null` for a non-web URI. */
  linkUrl?: string | null;
  /** The card's title for the ⋯ menu's "Copy title"; absent when the card has none. */
  title?: string | null;
  /** Extra ⋯ menu entries after the card's own (the other services it is on, "Also on"). */
  extraMenuContent?: ResourceExtraMenuContent;
  /** Whether the card is on screen: the tags are read from the first time it is. */
  isOnScreen?: boolean;
  /** The resource page's tags on the same thing's other links (`mergeOtherLinkTags`), in the tag list. */
  otherTagList?: readonly TMergedTag[];
  /** Whether `otherTagList` is still being read (the page's group, then its links' tags). */
  isOtherTagListLoading?: boolean;
  /**
   * The Pinakes card a post's (or a collection's) card is closed by: the tags on its other links join
   * the tag list as on the resource page (`getOtherLinks`: its tagged Also on entries, and the members'
   * refs when the page already read its group, never asked here for them), read with its own tags, only
   * in their `by_ids` batch. Its tags are still read and written on `uri` and `spellings` alone. An
   * event's group is read (shared with its card's "Other dates", `useEventFeed`) to find its feed.
   */
  card?: TPinakesCardView | null;
  /**
   * The labels a catalogue gives the resource (Pinakes `labels`, on a card built from a catalogue):
   * the tag bar offers them as suggested tags. Defaults to `card`'s.
   */
  labels?: readonly string[] | null;
  /**
   * The calendar feed a series date is part of, found by the page (`useEventFeed`); a card's footer
   * finds its `card`'s itself. With one, the tag bar switches between this date and all dates.
   */
  eventFeed?: TEventFeed | null;
  /** Whether the page could not tell `eventFeed` yet (`useEventFeed`'s `isUnknown`). */
  isEventFeedUnknown?: boolean;
  /** Whether the page is still reading what tells it (`useEventFeed`'s `isReading`). */
  isEventFeedReading?: boolean;
  /** The links the page knows as a calendar's (`useEventFeed`'s `calendarLinks`): never the date's own. */
  eventCalendarLinks?: readonly string[];
  /**
   * Whether the resource is an event with a date, whose link of a calendar's form is not its own; a card's footer
   * tells it by its `card`.
   */
  isEventDate?: boolean;
  /**
   * A pill that shows the platform's own embed (an X post's "Show on <site>"): on its own line above
   * the footer, so the footer's tags and buttons are the post's, never squeezed by it. A service's
   * player is picked in the card's header switch instead.
   */
  playOn?: ReactNode;
  /** `large`: under the resource page's large card, with its padding and the post's pills. */
  size?: 'default' | 'large';
}

/**
 * What closes an external resource card, in a post or atop its page: the post's own footer. The tags
 * and "+" on the left; on the right, in the post's order and in its buttons: Tags, Reply (a post
 * whose `parent` is the resource's URI), Post about this, Save and ⋯; an X post's card may have
 * "Show on <site>" (`playOn`) on a line above. Like the post's, the tags show only a few until
 * expanded; on a phone the buttons go under the tags. The pills are the post's own on the post
 * card's surface (the large card, `ResourceSurfaceProvider` `card`: a collection's item, a card in a
 * quoted post), else `surface="muted"` (`bg-card` pills) on a card inside a post.
 *
 * Counts show as a post's do, 0 included: the tag labels Nexus returned (`20+` at the read limit),
 * the replies and embeds Nexus counts (read with the tags), the public collections, else Pinakes'
 * count. No number while they are read or when the configured Nexus does not serve that count.
 *
 * On the resource page, the tags on the same thing's other links join the tag list (`otherTagList`); on
 * a card in a feed, those of its `card`'s other links, read by the footer itself.
 *
 * A date of a series (an event whose feed is known: `eventFeed`, or its `card`'s) starts its tag bar
 * with "This date ▾ / All dates ▾". This date: the tags are the date link's, and the feed's (the tags
 * on all its dates) join the other links' as secondary chips. All dates: the tags are read and written
 * on the feed's link, and the date's own join as secondary chips. Only the tag bar switches: replies,
 * saves, collections and counts stay on the date's link in both, without the feed's links among `spellings`.
 * While the event's group is not read, all of it, the tags too, is on `uri` alone.
 *
 * Inside a post being written (the composer's preview, the Reply and Repost dialogs: `navigable`
 * false), Reply and Post about this would open another composer over it: they show disabled, with
 * their counts. Tags, Save and ⋯ work as anywhere.
 *
 * Where a link's card is replaced while the link is read, its owner holds what is open here
 * (`useResourceActionDialogs`: Reply, Post about this, Save, ⋯), so the next card's footer keeps it.
 *
 * The zone is all controls, so a click on it never counts as a click through the card.
 */
export function ResourceActions({
  uri,
  spellings,
  spellingsByUri,
  postUri = uri,
  collectionsCount,
  tagsLabel,
  linkUrl = null,
  title,
  extraMenuContent,
  isOnScreen = true,
  otherTagList,
  isOtherTagListLoading = false,
  card,
  labels = card?.labels,
  eventFeed,
  isEventFeedUnknown = false,
  isEventFeedReading = false,
  eventCalendarLinks = [],
  isEventDate = Boolean(card?.start) && getResourceFamily(card!) === ResourceFamily.EVENT,
  playOn,
  size = 'default',
  replyCount,
  onReplySubmitted,
  onReply,
  onPost,
  openMenu,
  onOpenMenuChange,
}: ResourceActionsProps) {
  const ui = useTranslations('ResourceActions');
  const { requireAuth } = useRequireAuth();
  const isWriting = !useIsPostPreviewNavigable();
  // Once read, the tags stay while the card scrolls out of view.
  const [hasBeenOnScreen, setHasBeenOnScreen] = useState(isOnScreen);
  if (isOnScreen && !hasBeenOnScreen) setHasBeenOnScreen(true);
  // A series date's feed: the page's, else the card's own (its group, once on screen)
  const isEventCard = Boolean(card) && eventFeed === undefined && getResourceFamily(card!) === ResourceFamily.EVENT;
  const {
    feed: cardFeed,
    isUnknown: isCardFeedUnknown,
    isReading: isCardFeedReading,
    calendarLinks: cardCalendarLinks,
  } = useEventFeed(isEventCard ? card : null, { enabled: hasBeenOnScreen, links: [uri, ...(spellings ?? [])] });
  // The date's own links, the feed's left out (a feed's date was written by the feed's link). A date
  // with none of its own (its link is the calendar's) has no scope: its tags stay on its target as
  // before, which then holds the feed's links alone, never a date link beside them.
  const knownFeed = eventFeed ?? cardFeed;
  const isFeedUnknown = isEventFeedUnknown || isCardFeedUnknown;
  const calendarLinks = [...eventCalendarLinks, ...cardCalendarLinks, ...(card?.calendar_links ?? [])];
  const dateLinks = knownFeed
    ? getEventDateLinks(
        isFeedUnknown ? [uri] : [uri, ...(spellings ?? [])],
        knownFeed,
        card,
        isEventDate,
        calendarLinks,
      )
    : [];
  const feed = dateLinks.length > 0 ? knownFeed : null;
  // What Save, the counts and the tags are on besides `uri`: the links on its side alone, as a calendar is a
  // resource of its own, never saved, counted or removed as its date. None until the event's group tells which
  // links are a calendar's.
  const calendars = { feed: knownFeed, calendarLinks, isUnknown: isFeedUnknown, isDate: isEventDate };
  const ownSpellings = spellings && getEventOwnLinks(uri, spellings, calendars);
  // The ones held back meanwhile that may be the date's: Save shows what the viewer has under them
  const unsureSpellings = spellings && getEventUnsureLinks(uri, spellings, calendars);
  const [tagScope, setTagScope] = useState<TTagScope>('date');
  const isAllDates = feed !== null && tagScope === 'all';
  // The tag bar's own link: the date's (with its spellings), or the feed's on all dates; never a link
  // of the other scope. Only the tags switch: everything else in the footer stays on `uri`.
  const feedLinks = feed ? [feed.uri, ...(feed.refs ?? [])] : [];
  const [tagUri, ...tagSpellings] = !feed ? [uri, ...(ownSpellings ?? [])] : isAllDates ? feedLinks : dateLinks;
  // The other scope's links, read as other links: the feed's on this date, the date's on all dates,
  // named for a tag's detail ("This date", "All dates")
  const scopeLinks: TOtherLink[] = !feed
    ? []
    : isAllDates
      ? dateLinks.map((link) => ({ uri: link, name: ui('thisDate') }))
      : feedLinks.map((link) => ({ uri: link, name: ui('allDates') }));
  const resourceTags = useResourceTags(tagUri, { enabled: hasBeenOnScreen, spellings: tagSpellings, spellingsByUri });
  // A card's other links, as on the resource page, read with its own tags in their `by_ids` batch; the
  // members' refs join once a group another reader already read is found.
  const { data: group } = usePinakesGroup(card?.group?.id, { cachedOnly: true });
  const otherLinks =
    card && hasBeenOnScreen
      ? getOtherLinks(card, group?.members, new Set([...getOwnLinkUris(card, uri, uri), ...(spellings ?? [])]))
      : [];
  // The scope's links in the same `by_ids` batch as the card's other links
  const otherLinkTags = useOtherLinkTags(hasBeenOnScreen ? [...otherLinks, ...scopeLinks] : [], { byIdsOnly: true });
  // A read keeps the link it was asked with: a scope's link is named in the language shown now
  const scopeNames = new Map(scopeLinks.map((link) => [link.uri, link.name]));
  const otherReads =
    scopeNames.size === 0
      ? otherLinkTags.reads
      : otherLinkTags.reads.map((read) => {
          const name = scopeNames.get(read.link.uri);
          return name === undefined || name === read.link.name ? read : { ...read, link: { ...read.link, name } };
        });
  const otherTags = otherTagList
    ? joinMergedTags(otherTagList, mergeOtherLinkTags(otherReads))
    : mergeOtherLinkTags(otherReads);
  // Read with the tags (one answer): no request of its own.
  const counts = useResourceCounts(uri, { spellings: ownSpellings });
  // 0 for a link Nexus has no record of; no number while read or for a count Nexus does not serve.
  const countOf = (key: 'replies' | 'embeds') => (counts === null ? 0 : counts?.[key]);
  const replies = replyCount ?? countOf('replies');
  const embeds = countOf('embeds');
  const collections = counts?.collections ?? collectionsCount;
  const [isTagsExpanded, setIsTagsExpanded] = useState(false);
  const [isReplying, setIsReplying] = useState(false);
  // Held by the footer's owner when it has one, so a card that replaces this one keeps it open
  const menuProps = (menu: TResourceMenu) =>
    onOpenMenuChange && {
      open: openMenu === menu,
      onOpenChange: (open: boolean) => onOpenMenuChange(open ? menu : null),
    };
  const tagsId = useId();
  const tagCount = resourceTags.isLoading || resourceTags.isError ? undefined : resourceTags.tags.length;
  const tagCountText = tagCount === undefined ? undefined : `${tagCount}${resourceTags.isAtReadLimit ? '+' : ''}`;
  const tagsButtonLabel =
    tagCountText === undefined ? tagsLabel : ui('labelCount', { label: tagsLabel, count: tagCountText });
  const isLarge = size === 'large';
  const onCard = useResourceSurface() === 'card';
  const surface = isLarge || onCard ? 'default' : 'muted';
  // A reply's `parent` must be a URI the app writes (a web link or a known identifier scheme).
  const canReply = isExternalParentUri(uri);
  const replyLabel = !canReply
    ? ui('repliesToThisExternalResourceAreNotSupported')
    : isWriting
      ? ui('replyToThisExternalResourceNotAvailableWhileWriting')
      : ui('replyToThisExternalResource');
  // The same, with how many posts reply to it
  const replyCountLabel =
    !canReply || replies === undefined
      ? replyLabel
      : isWriting
        ? ui('replyToThisExternalResourceNotAvailableWhileWritingCount', { count: replies })
        : ui('replyToThisExternalResourceCount', { count: replies });

  return (
    <Container
      overrideDefaults
      data-resource-controls
      data-testid="resource-actions"
      data-size={size}
      className={cn('@container/resource-actions flex min-w-0 flex-col gap-3', isLarge ? 'px-6 py-4' : 'px-4 py-3')}
    >
      {playOn && (
        <Container overrideDefaults data-testid="resource-player-row" className="flex">
          {playOn}
        </Container>
      )}
      {/*
        The post footer's layout (`PostInlineTagsActions`), also staying stacked in a narrow grid cell.
        Beside the expanded tags the buttons sit at the bottom, as beside the post's tags panel.
      */}
      <Container
        overrideDefaults
        data-testid="resource-footer"
        className={cn(
          'flex min-w-0 flex-col items-start gap-3 md:flex-row md:justify-between md:gap-4',
          '@max-xl/grid:flex-col! @max-xl/grid:items-start! @max-xl/grid:gap-3!',
          isTagsExpanded ? 'md:items-end' : 'md:items-start',
        )}
      >
        <ResourceTagBar
          resourceTags={resourceTags}
          label={tagsLabel}
          id={tagsId}
          isExpanded={isTagsExpanded}
          uri={tagUri}
          otherTags={otherTags}
          scope={feed ? { kind: isAllDates ? 'date' : 'all', uris: scopeLinks.map((link) => link.uri) } : undefined}
          control={feed ? <ResourceTagScope scope={tagScope} onScopeChange={setTagScope} /> : undefined}
          // The labels are the resource's: not offered on a series date, whose tag bar may write on its feed,
          // nor while the other links' tags are read (they would take the suggestions' places under a tap)
          suggestedLabels={feed || isOtherTagListLoading || otherLinkTags.isLoading ? undefined : labels}
        />
        {/*
          The post's action row (`PostActionsBar`'s classes). Beside the tags (from md) it keeps its
          width and one row, the tags wrap instead; stacked in a narrow grid cell it may wrap again.
        */}
        <Container
          overrideDefaults
          data-testid="resource-action-row"
          className={cn(
            'flex flex-wrap gap-2 md:shrink-0 md:flex-nowrap @max-xl/grid:flex-wrap!',
            // On a narrow card (a phone, a quoted post) the buttons close up, so ⋯ stays on their row. A card in a
            // post on a phone (the body is at least 375 px wide) gets the 2xs step, with room for counts.
            '@max-sm/resource-actions:gap-1.5 @max-sm/resource-actions:[&>*]:px-2.5!',
            '@max-2xs/resource-actions:gap-1 @max-2xs/resource-actions:[&>*]:gap-1! @max-2xs/resource-actions:[&>*]:px-2!',
            '@max-action-row-tight/resource-actions:[&>*]:px-1.5!',
            '@max-action-row-tiny/resource-actions:gap-0.5',
            '@max-action-row-min/resource-actions:[&>*]:gap-0.5! @max-action-row-min/resource-actions:[&>*]:px-1!',
          )}
        >
          <PostActionButton
            icon={Tag}
            surface={surface}
            count={tagCountText}
            ariaLabel={tagsButtonLabel}
            title={tagsButtonLabel}
            aria-expanded={isTagsExpanded}
            aria-controls={tagsId}
            // Like the post's Tags button: showing the tags is a read, the input asks to sign in itself.
            onClick={() => setIsTagsExpanded((isExpanded) => !isExpanded)}
            data-testid="resource-tags-button"
          />
          <PostActionButton
            icon={MessageCircle}
            surface={surface}
            count={canReply ? replies : undefined}
            ariaLabel={replyCountLabel}
            title={replyLabel}
            disabled={!canReply || isWriting}
            onClick={() => requireAuth(() => (onReply ? onReply(uri) : setIsReplying(true)))}
            data-testid="resource-reply-button"
          />
          <ResourcePostButton uri={postUri} count={embeds} surface={surface} isWriting={isWriting} onPost={onPost} />
          <ResourceSavePicker
            uri={uri}
            spellings={ownSpellings}
            unsureSpellings={unsureSpellings}
            isReadingUnsure={isEventFeedReading || isCardFeedReading}
            collectionsCount={collections}
            surface={surface}
            {...menuProps('save')}
          />
          <ResourceMoreMenu
            uri={uri}
            linkUrl={linkUrl}
            title={title}
            extraMenuContent={extraMenuContent}
            surface={surface}
            {...menuProps('more')}
          />
        </Container>
      </Container>
      {isReplying && (
        <DialogReply
          resourceUri={uri}
          open={isReplying}
          onOpenChangeAction={setIsReplying}
          onReplySubmitted={onReplySubmitted}
        />
      )}
    </Container>
  );
}
