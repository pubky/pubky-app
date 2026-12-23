'use client';

import { type MouseEvent, type ReactNode, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { TagKind } from '@/application/tag/tag.types';
import { Container } from '@/atoms/Container/Container';
import { POST_TAGS_MAX_LENGTH, POST_TAGS_MAX_TOTAL_CHARS } from '@/config/tags';
import { useEnrichedTags } from '@/hooks/useEnrichedTags/useEnrichedTags';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import type { TMergedTag } from '@/hooks/useOtherLinkTags/useOtherLinkTags.types';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import type { UseResourceTagsResult } from '@/hooks/useResourceTags/useResourceTags.types';
import { useStableValue } from '@/hooks/useStableValue/useStableValue';
import { canonicalizeTagLabel, generateRandomColor, getDisplayTags } from '@/libs/utils/utils';
import { PostTag } from '@/molecules/PostTag/PostTag';
import { getLinkHost } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceSourceIcon } from '@/molecules/ResourceCard/ResourceSourceIcon';
import type { TaggerWithAvatar, TagWithAvatars } from '@/molecules/TaggedItem/TaggedItem.types';
import { TaggedList } from '@/molecules/TaggedList/TaggedList';
import { TagInput } from '@/molecules/TagInput/TagInput';
import { WhoTaggedExpandedList } from '@/molecules/WhoTaggedExpandedList/WhoTaggedExpandedList';
import { ClickableTagsList } from '@/organisms/ClickableTagsList/ClickableTagsList';
import { withResourceViewerListed } from '@/pipes/tag/tag.resource';
import type { NexusTag } from '@/services/nexus/nexus.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import type { ResourceTagBar as ResourceTagBarMessages } from '../../../../messages/en-US.json';
import {
  getSuggestedTags,
  getTagPeople,
  MAX_OTHER_TAGS,
  type TTagPeople,
  type TTagPerson,
} from './ResourceTagBar.utils';
import type { TTagScope } from './ResourceTagScope';

type TResourceTagBarTranslator = ReturnType<typeof useTranslations<'ResourceTagBar'>>;
type TChipLabelKey = keyof typeof ResourceTagBarMessages;
/** Where a chip's label is besides the link: on other services, on a series date's other scope, or both. */
type TChipWhere = 'services' | TTagScope | 'dateAndServices' | 'allAndServices';
/** A chip's name: when every person is counted, and when Nexus counts more than it lists ("at least"). */
type TChipLabelKeys = Readonly<Record<TChipWhere, readonly [exact: TChipLabelKey, atLeast: TChipLabelKey]>>;

/** The name of a chip whose label only other links have: nobody here yet, a press adds it here. */
const SECONDARY_CHIP_LABELS: TChipLabelKeys = {
  services: ['zeroHereTotalOnOtherServices', 'zeroHereAtLeastTotalOnOtherServices'],
  date: ['zeroHereTotalOnThisDate', 'zeroHereAtLeastTotalOnThisDate'],
  all: ['zeroHereTotalOnAllDates', 'zeroHereAtLeastTotalOnAllDates'],
  dateAndServices: ['zeroHereTotalOnThisDateAndOtherServices', 'zeroHereAtLeastTotalOnThisDateAndOtherServices'],
  allAndServices: ['zeroHereTotalOnAllDatesAndOtherServices', 'zeroHereAtLeastTotalOnAllDatesAndOtherServices'],
};
/** The name of an own chip whose label other links have too: how many here and across them. */
const OWN_CHIP_LABELS: TChipLabelKeys = {
  services: ['countHereTotalAcrossServices', 'countHereAtLeastTotalAcrossServices'],
  date: ['countHereTotalWithThoseOnThisDate', 'countHereAtLeastTotalWithThoseOnThisDate'],
  all: ['countHereTotalWithThoseOnAllDates', 'countHereAtLeastTotalWithThoseOnAllDates'],
  dateAndServices: ['countHereTotalAcrossServicesAndOnThisDate', 'countHereAtLeastTotalAcrossServicesAndOnThisDate'],
  allAndServices: ['countHereTotalAcrossServicesAndOnAllDates', 'countHereAtLeastTotalAcrossServicesAndOnAllDates'],
};
/** No taggers to look up: while collapsed, the post's tag list looks its chips' taggers up itself. */
const NO_TAGS: TagWithAvatars[] = [];

interface ResourceTagBarProps {
  /** The link's tags and the viewer's writes, read once by the zone (its Tags button counts them). */
  resourceTags: UseResourceTagsResult;
  /** Names what is tagged ("Tags on this video"): the list's accessible name, not shown. */
  label: string;
  /** The list's id, for the zone's Tags button to point at (`aria-controls`). */
  id?: string;
  /** The link the tags are on: its icon marks who tagged it here in a tag's detail (`otherTags`). */
  uri?: string;
  /** The zone's Tags button shows every tag and the tag input; otherwise a few tags and "+" show. */
  isExpanded: boolean;
  /**
   * The tags of the same thing's other links (the resource page's, `mergeOtherLinkTags`), merged
   * into the list: an own chip counts the people across them too, the labels only they have follow
   * as secondary chips.
   */
  otherTags?: readonly TMergedTag[];
  /**
   * A series date's other scope among the other links (`ResourceActions`): its links (the feed's on
   * this date, the date's on all dates) and which it is (`all`: all dates, `date`: this date). A chip
   * whose label is there says so in its name and hover text ("On all dates"); nothing more shows.
   */
  scope?: { kind: TTagScope; uris: readonly string[] };
  /** Shown first, before the chips and before the expanded input: the scope's switch. */
  control?: ReactNode;
  /**
   * The labels the card's catalogue gives it (Pinakes `labels`): offered after the people's tags as
   * suggested tags ("tag +": the look of a tag not here yet, a "+" for its count), without the labels a
   * chip of the bar shows (its own tags, and the other services' it lists). A press adds the viewer's tag
   * here as adding one does; it then shows as theirs.
   */
  suggestedLabels?: readonly string[] | null;
  /**
   * The tags at the end of an item's row (a show's episode list): the chips alone (the post's tag
   * budget), right-aligned from `sm` up, with no "+": the item is tagged on its own page.
   */
  inline?: boolean;
}

/** Where a merged tag is besides the link: on the scope's links only, on them too, or not on them. */
type TScopeHit = 'only' | 'also' | null;

/**
 * How long after a suggestion's press the bar ignores presses: the added tag moves to the front as the
 * viewer's (or adds a row once expanded), so a quick second tap would land on whatever moved under the
 * pointer (a chip, a row's taggers or search button).
 */
export const SUGGESTION_PRESS_GUARD_MS = 300;

/** Whether a press at `pressedAt` (ms, `Date.now()`) is less than `SUGGESTION_PRESS_GUARD_MS` ago. */
const isWithinPressGuard = (pressedAt: number) => Date.now() - pressedAt < SUGGESTION_PRESS_GUARD_MS;

/**
 * The tags people put on an external resource, in the post's tag list (`ClickableTagsList`) given the
 * link's tags and writes: the app's tag chips (label and count, the viewer's own highlighted, tagger
 * avatars on hover), each toggling the viewer's tag, the first few that fit the post's budget, then "+"
 * to add one. Expanded (the Tags button) it is laid out as the post's tags panel (`PostTagsPanel`) from
 * the panel's parts: the tag input on top, then every tag on its own line with its search button and
 * taggers. With no tags yet only "+" shows. Signed out, every write asks to sign in.
 *
 * On the resource page the same thing's other links' tags join the one list (`otherTags`): the
 * link's own tags first, a label also on other services with the people across all of them muted
 * after its count ("5 (10)"); then, in the places the own tags leave free (all of them once
 * expanded), the labels only other services have as secondary chips, most popular first, counted
 * the same way with nobody here yet ("0 (3)"): a press adds the tag here. Such a tag's detail
 * (hover, or its taggers once expanded) lists each person once, the people who tagged this link
 * first, each with the icons of the links they tagged.
 *
 * A card a catalogue describes (`suggestedLabels`) offers its labels as suggested tags after those:
 * in the places the tags leave free, and all of them under the tags once expanded. A press adds the
 * viewer's tag, the same write as the input's.
 *
 * Inline (`inline`), at the end of an item's row, it shows the same chips and no "+" (no suggestions).
 */
export function ResourceTagBar({
  resourceTags,
  label,
  id,
  uri,
  isExpanded,
  otherTags = [],
  scope,
  control,
  suggestedLabels,
  inline = false,
}: ResourceTagBarProps) {
  const ui = useTranslations('ResourceTagBar');
  const { isAuthenticated, requireAuth } = useRequireAuth();
  const viewerId = useAuthStore((state) => state.currentUserPubky);
  // As on the post: expanding must not pop the phone's keyboard, only "+" focuses the input there.
  const isMobile = useIsMobile();
  const { tags, addTag, toggleTag } = resourceTags;
  const suggestionPressedAt = useRef(Number.NEGATIVE_INFINITY);
  // Every press inside the bar, caught before it reaches a chip, a row's buttons or a link.
  const ignorePressAfterSuggestion = (event: MouseEvent) => {
    if (!isWithinPressGuard(suggestionPressedAt.current)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const elsewhere = new Map(otherTags.map((tag) => [tag.label, tag]));
  const ownLabels = new Set(tags.map((tag) => canonicalizeTagLabel(tag.label)));
  const peopleOf = (tag: Pick<TagWithAvatars, 'label' | 'isSecondary'>): TTagPeople | undefined => {
    const other = elsewhere.get(canonicalizeTagLabel(tag.label));
    if (!other) return undefined;
    const own = tag.isSecondary ? undefined : tags.find((tagHere) => tagHere.label === tag.label);
    // The viewer is here when Nexus marks the tag theirs, also when its sample of taggers left them out.
    return getTagPeople(own && withResourceViewerListed([own], viewerId)[0], other);
  };
  const scopeUris = new Set(scope?.uris);
  const scopeHitOf = (tag: Pick<TagWithAvatars, 'label'>): TScopeHit => {
    const sources = elsewhere.get(canonicalizeTagLabel(tag.label))?.sources ?? [];
    const inScope = sources.filter((source) => scopeUris.has(source.uri)).length;
    return inScope === 0 ? null : inScope === sources.length ? 'only' : 'also';
  };
  // Shown as the viewer's when they hold it here or on another link; a write goes by the link's own tag.
  const isViewers = (tag: Pick<NexusTag, 'label' | 'relationship'>) =>
    tag.relationship || Boolean(elsewhere.get(canonicalizeTagLabel(tag.label))?.relationship);
  // One list while its tags read the same: a new one on every render would make useEnrichedTags look up
  // the taggers again (a Dexie live query) and its answer render the bar again, without end.
  const barTags = useStableValue([
    ...tags.map((tag): TagWithAvatars => {
      const people = peopleOf(tag);
      const relationship = isViewers(tag);
      if (!people) return { ...tag, taggers: tag.taggers.map((tagger) => ({ id: tagger })), relationship };
      // The total shows only when it adds people (one person on two services is counted once).
      const total = people.total > tag.taggers_count ? people.total : undefined;
      return {
        ...tag,
        taggers: [...people.here, ...people.elsewhere].map(({ id }) => ({ id })),
        total,
        relationship,
      };
    }),
    ...otherTags
      .filter((tag) => !ownLabels.has(tag.label))
      .slice(0, MAX_OTHER_TAGS)
      .map((tag): TagWithAvatars => ({
        label: tag.label,
        taggers: tag.taggers.map((tagger) => ({ id: tagger })),
        // Nobody here yet: "0 (n)", n counted like an own chip's total (each person once).
        taggers_count: 0,
        total: getTagPeople(undefined, tag).total,
        relationship: Boolean(tag.relationship),
        tag_uri: null,
        isSecondary: true,
      })),
  ]);
  // The catalogue's labels no chip shows yet; one the viewer adds becomes their chip and leaves here. Not
  // while the link's tags are read: they would take the suggestions' places and move them under a tap.
  const suggestions =
    inline || resourceTags.isLoading
      ? []
      : getSuggestedTags(
          suggestedLabels,
          barTags.map((tag) => tag.label),
        );
  // A pressed suggestion becomes the viewer's chip and its own chip goes: one pressed while it held the
  // focus (the keyboard's press) would leave the focus on nothing. It moves to the suggestion that took
  // its place, else the one before it, else the added tag's chip, else the bar's first control.
  const barRef = useRef<HTMLDivElement>(null);
  const pressedSuggestion = useRef<{ label: string; index: number } | null>(null);
  useEffect(() => {
    const pressed = pressedSuggestion.current;
    const bar = barRef.current;
    // Still offered: the write has not shown yet, or failed
    if (!pressed || !bar || suggestions.includes(pressed.label)) return;
    pressedSuggestion.current = null;
    // Only a focus that went with the chip: one the viewer moved meanwhile stays where it is
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    const chips = [...bar.querySelectorAll<HTMLElement>('[data-tag-label]')];
    const offered = chips.filter(isSuggestionChip);
    const next =
      offered[Math.min(pressed.index, offered.length - 1)] ??
      chips.find((chip) => chip.dataset.tagLabel === pressed.label) ??
      bar.querySelector<HTMLElement>('input:not(:disabled), button:not(:disabled)');
    next?.focus();
  });
  const viewerTags = tags.filter((tag) => tag.relationship);
  // The same chips for the post's tag list, in Nexus' shape. `relationship` is the link's own there: the
  // list's input refuses a typed label only when the viewer holds it here (the chip shows `isViewers`).
  const listTags = useStableValue(
    barTags.map((tag): NexusTag => ({
      label: tag.label,
      taggers: tag.taggers.map((tagger) => tagger.id),
      taggers_count: tag.taggers_count,
      relationship: viewerTags.some((own) => own.label === tag.label),
    })),
  );
  const chips = new Map(barTags.map((tag) => [tag.label, tag]));
  // The bar's chip for a tag the list hands back, with the taggers the list looked up.
  const chipOf = (tag: TagWithAvatars): TagWithAvatars => ({ ...tag, ...chips.get(tag.label), taggers: tag.taggers });
  const { enrichedTags } = useEnrichedTags(isExpanded ? barTags : NO_TAGS);
  // An own chip toggles the viewer's tag on this link by its own tag (its own relationship and file, never
  // another link's); a secondary one adds it to this link (it then is an own chip).
  const pressTag = (tag: TagWithAvatars) =>
    requireAuth(() => {
      const own = tag.isSecondary ? undefined : tags.find((tagHere) => tagHere.label === tag.label);
      void (own ? toggleTag(own) : addTag(tag.label));
    });
  // As "+" does: the viewer's tag here, asking to sign in first when signed out.
  const renderSuggestion = (suggestion: string) => (
    <PostTag
      key={`suggested:${suggestion}`}
      label={suggestion}
      variant="suggested"
      color={generateRandomColor(suggestion)}
      aria-label={ui('labelSuggestedTagAddItHere', { label: suggestion })}
      data-testid="resource-suggested-tag"
      onClick={({ currentTarget }) =>
        requireAuth(() => {
          suggestionPressedAt.current = Date.now();
          const offered = [...(barRef.current?.querySelectorAll('[data-tag-label]') ?? [])].filter(isSuggestionChip);
          pressedSuggestion.current =
            document.activeElement === currentTarget
              ? { label: suggestion, index: offered.indexOf(currentTarget) }
              : null;
          void addTag(suggestion);
        })
      }
    />
  );
  const renderPeople = (tag: TagWithAvatars) => {
    const people = peopleOf(tag);
    return people && <TagPeople people={people} uri={uri} taggers={tag.taggers} />;
  };

  if (isExpanded) {
    // `PostTagsPanel`'s layout and parts, not the panel: it reads a post's tags itself (`usePostTags`: local
    // rows, pages, a skeleton) and gives its input the rows' tags, while these rows hold other links' tags
    // too, which the input must not take for this link's. The input stays until the Tags button collapses.
    return (
      <Container
        ref={barRef}
        id={id}
        role="group"
        aria-label={label}
        data-testid="resource-tag-bar"
        className="min-w-0 flex-1 gap-2"
        onClickCapture={ignorePressAfterSuggestion}
      >
        <Container overrideDefaults className="flex w-fit max-w-full flex-col gap-2">
          {control}
          <TagInput
            onTagAdd={addTag}
            existingTags={tags}
            viewerTags={viewerTags}
            disabled={!isAuthenticated}
            onClick={isAuthenticated ? undefined : () => requireAuth(() => undefined)}
            currentTagsCount={tags.length}
            enableApiSuggestions={isAuthenticated}
            excludeFromApiSuggestions={tags.map((tag) => tag.label)}
            addOnSuggestionClick
            autoFocus={isAuthenticated && !isMobile}
          />
          {enrichedTags.length > 0 && (
            <Container overrideDefaults className="max-h-80 overflow-x-hidden overflow-y-auto pr-1">
              <TaggedList tags={enrichedTags} onTagToggle={pressTag} renderExpandedTaggers={renderPeople} />
            </Container>
          )}
          {suggestions.length > 0 && (
            <Container
              overrideDefaults
              role="group"
              aria-label={ui('suggestedTags')}
              data-testid="resource-suggested-tags"
              className="flex flex-wrap gap-2"
            >
              {suggestions.map(renderSuggestion)}
            </Container>
          )}
        </Container>
      </Container>
    );
  }
  // The post's budget, the tags first (the list keeps the same ones); the suggestions take the places they
  // leave free.
  const displayLabels = getDisplayTags([...barTags.map((tag) => tag.label), ...suggestions], {
    maxTagLength: POST_TAGS_MAX_LENGTH,
    maxTotalChars: POST_TAGS_MAX_TOTAL_CHARS,
  });
  const visibleSuggestions = suggestions.filter((suggestion) => displayLabels.includes(suggestion));

  // The post footer's tag list (`ClickableTagsList`) with the post's budget: the chips, then "+" and its input.
  return (
    <Container
      ref={barRef}
      overrideDefaults
      id={id}
      role="group"
      aria-label={label}
      data-testid="resource-tag-bar"
      className="min-w-0"
      onClickCapture={ignorePressAfterSuggestion}
    >
      <ClickableTagsList
        // Not an entity of the app: the list reads nothing, the link's tags and writes are given to it.
        taggedId={null}
        taggedKind={TagKind.POST}
        tags={listTags}
        maxTagLength={POST_TAGS_MAX_LENGTH}
        maxTotalChars={POST_TAGS_MAX_TOTAL_CHARS}
        showAddButton={!inline}
        addMode={!inline}
        className={inline ? 'sm:justify-end' : undefined}
        onTagClick={(tag) => pressTag(chipOf(tag))}
        onTagAdd={addTag}
        getTagProps={(tag) => {
          const chip = chipOf(tag);
          const scopeHit = scope ? scopeHitOf(chip) : null;
          return {
            total: chip.total,
            variant: chip.isSecondary ? 'secondary' : 'default',
            selected: chip.relationship,
            'aria-label': getChipLabel(
              chip,
              peopleOf(chip),
              scope && scopeHit ? { kind: scope.kind, hit: scopeHit } : null,
              ui,
            ),
            title: scope && scopeHit ? (scope.kind === 'all' ? ui('onAllDates') : ui('onThisDate')) : undefined,
          };
        }}
        renderTagPopover={(tag) => renderPeople(chipOf(tag))}
        leadingContent={control}
        trailingContent={visibleSuggestions.map(renderSuggestion)}
      />
    </Container>
  );
}

/** Whether a chip of the bar (`PostTag`) is a suggested tag's. */
const isSuggestionChip = (chip: Element) => chip instanceof HTMLElement && chip.dataset.variant === 'suggested';

/**
 * A chip's name when its label is on other services: how many here and across them (an own chip),
 * or none here, how many elsewhere and that a press adds it here (a secondary chip). Otherwise the
 * post tag's own name. A label on a series date's other scope (`scope`, "all dates") names it. Each
 * is one sentence of its own (`SECONDARY_CHIP_LABELS`, `OWN_CHIP_LABELS`).
 */
function getChipLabel(
  tag: TagWithAvatars,
  people: TTagPeople | undefined,
  scope: { kind: TTagScope; hit: Exclude<TScopeHit, null> } | null,
  ui: TResourceTagBarTranslator,
): string | undefined {
  if (!people) return undefined;
  const where: TChipWhere = !scope
    ? 'services'
    : scope.hit === 'only'
      ? scope.kind
      : scope.kind === 'all'
        ? 'allAndServices'
        : 'dateAndServices';
  const [exact, atLeast] = (tag.isSecondary ? SECONDARY_CHIP_LABELS : OWN_CHIP_LABELS)[where];
  return ui(people.isComplete ? exact : atLeast, {
    label: tag.label,
    count: tag.taggers_count,
    total: people.total,
  });
}

/**
 * Who put a tag on the link and on the same thing's other links (`getTagPeople`), in the app's who
 * tagged list: the people who tagged this link, a thin rule, the people who tagged it only
 * elsewhere, each row ending in the icons of the links they tagged (this one first). "+N" for the
 * people Nexus counts but does not list.
 */
function TagPeople({ people, uri, taggers }: { people: TTagPeople; uri?: string; taggers: TaggerWithAvatar[] }) {
  const ui = useTranslations('ResourceTagBar');
  const byId = new Map([...people.here, ...people.elsewhere].map((person) => [person.id, person]));
  const isHere = new Set(people.here.map((person) => person.id));
  return (
    <WhoTaggedExpandedList
      taggerIds={people.here.map((person) => person.id)}
      secondaryTaggerIds={people.elsewhere.map((person) => person.id)}
      // The two groups of a tag's detail, for screen readers only
      groupNames={[ui('taggedOnThisLink'), ui('taggedOnlyOnOtherServices')]}
      fallbackTaggers={taggers}
      moreCount={people.total - byId.size}
      renderTaggerAside={(taggerId) => (
        <TaggerLinks links={byId.get(taggerId)?.links ?? []} isHere={isHere.has(taggerId)} uri={uri} />
      )}
      data-testid="resource-tag-people"
    />
  );
}

/** The icons of the links one person put a tag on: this link's first, each service once. */
function TaggerLinks({ links, isHere, uri }: { links: TTagPerson['links']; isHere: boolean; uri?: string }) {
  const ui = useTranslations('ResourceTagBar');
  // Another spelling on this link's own site (a second Spotify link) shows no second icon.
  const hereHost = isHere && uri ? getLinkHost(uri) : null;
  const others = hereHost ? links.filter((link) => getLinkHost(link.uri) !== hereHost) : links;
  const shown = others.filter((link, index) => others.findIndex((other) => other.name === link.name) === index);
  const services = shown.map((link) => link.name).join(', ');
  const text = !isHere
    ? ui('taggedOnServices', { services })
    : services
      ? ui('taggedHereAndOnServices', { services })
      : ui('taggedHere');
  return (
    <Container overrideDefaults className="flex shrink-0 items-center gap-1" data-testid="resource-tagger-links">
      {isHere && uri && <ResourceSourceIcon uri={uri} />}
      {shown.map((link) => (
        <ResourceSourceIcon key={link.uri} uri={link.uri} />
      ))}
      <span className="sr-only">{text}</span>
    </Container>
  );
}
