'use client';

import { useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { getResourceRoute } from '@/app/routes';
import { Container } from '@/atoms/Container/Container';
import { Link } from '@/atoms/Link/Link';
import { useResourceLinkModeration } from '@/hooks/useResourceModeration/useResourceLinkModeration';
import type { UseResourceModerationResult } from '@/hooks/useResourceModeration/useResourceModeration.types';
import { getResourceImageUrl } from '@/libs/image/resourceImage';
import type { MediaQueue } from '@/libs/utils/mediaSession';
import { useIsPostPreviewNavigable } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import {
  ResourceModerationProvider,
  useHasResourceModerationScope,
  useResourceMediaModeration,
} from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { ResourceAudioPlayer } from '@/molecules/ResourcePlayer/ResourceAudioPlayer';
import type { PostActionSurface } from '@/organisms/PostActionsBar/PostActionButton';
import { IMAGE_EPISODE_MAX_LENGTH } from '@/pipes/image/image.validators';
import type { TPinakesEpisode } from '@/services/pinakes/pinakes.types';
import { EPISODES_ANCHOR, getHttpUrl, getResourceTarget, type TPlayableEpisode } from './ResourceCard.utils';
import { formatDuration, formatFactDate } from './ResourceFacts.utils';

/** How many of a show's latest episodes its card lists: the newest, then two more. */
export const CARD_EPISODES = 3;

/** The show an episode row is from: its name, cover and link. */
export interface TEpisodeShow {
  uri: string;
  name?: string | null;
  /** The show's cover, as its card carries it. */
  image?: string | null;
}

/**
 * An episode's art on the app's image route (`getResourceImageUrl`, named by its show's card and,
 * for an episode the show's card does not list, its title): its own, else the show's cover; `null`
 * with neither. A title longer than the route searches for (`IMAGE_EPISODE_MAX_LENGTH`) is left out,
 * which the route would refuse: the art the show's card lists still shows.
 */
export function getEpisodeArtUrl(episode: Pick<TPinakesEpisode, 'image' | 'name'>, show: TEpisodeShow): string | null {
  const own = getHttpUrl(episode.image);
  const title = episode.name?.trim() ?? '';
  return own
    ? getResourceImageUrl(show.uri, own, { episode: title.length <= IMAGE_EPISODE_MAX_LENGTH ? title : null })
    : getResourceImageUrl(show.uri, getHttpUrl(show.image));
}

interface ResourceEpisodeRowProps {
  episode: TPinakesEpisode;
  /** The episode's audio (`getAudioStreamUrl`). */
  audioUrl: string;
  show: TEpisodeShow;
  featured?: boolean;
  surface?: PostActionSurface;
  /** As its card's: the episode's own tags are read once the card is first on screen. Defaults to `true`. */
  isOnScreen?: boolean;
  /** The rows around it, for the media session's previous and next track (`ResourceAudioPlayer`). */
  queue?: MediaQueue;
  onStartable?: (start: (() => void) | undefined) => void;
}

/**
 * The moderation of an episode's row: its show's (the scope around the row) and the episode's own, on
 * its link folded as every resource's with its aliases read along (`getResourceTarget`, as the full
 * list's `EpisodeTags` reads them: the one shared read per link). `blurred` while either is (a blur
 * either one settled shows at once), else `pending` while either is read, `clear` once both are; a
 * reveal shows each one that is blurred. Outside
 * any moderation scope nothing is moderated, as for every media (`useResourceMediaModeration`), and
 * nothing is read for it. `isOwnBlurred`: the episode's own label is what blurs it, or one of the two.
 */
function useEpisodeModeration(
  episode: TPinakesEpisode,
  isOnScreen: boolean,
): { moderation: UseResourceModerationResult; isOwnBlurred: boolean } {
  const show = useResourceMediaModeration();
  const target = episode.uri
    ? getResourceTarget({ uri: episode.uri, refs: [], aliases: episode.aliases }, episode.uri)
    : null;
  const isModerated = useHasResourceModerationScope();
  const own = useResourceLinkModeration(isModerated ? (target?.uri ?? null) : null, {
    spellings: target?.spellings,
    isOnScreen,
  });
  const statuses = [show.status, own.status];
  // What the row shows stays only where each one still read may keep it
  const pending = [show, own].filter(({ status }) => status === 'pending');
  const keepsLoaded = pending.length > 0 && pending.every((moderation) => moderation.keepsLoaded);
  return {
    moderation: {
      status: statuses.includes('blurred') ? 'blurred' : statuses.includes('pending') ? 'pending' : 'clear',
      ...(keepsLoaded && { keepsLoaded }),
      reveal: () => {
        if (show.status === 'blurred') show.reveal();
        if (own.status === 'blurred') own.reveal();
      },
    },
    isOwnBlurred: own.status === 'blurred',
  };
}

/**
 * One of a show's episodes as a row (`ResourceAudioPlayer`): Play, its title (opening the episode's
 * own resource page, as does a press anywhere on the row but Play; in a new tab where links may not
 * navigate), its date and length. Play plays it in place, in the app's player, as the show's. Its art
 * and its audio wait for both the show's moderation and the episode's own (`useEpisodeModeration`).
 */
export function ResourceEpisodeRow({
  episode,
  audioUrl,
  show,
  featured = false,
  surface,
  isOnScreen = true,
  queue,
  onStartable,
}: ResourceEpisodeRowProps) {
  const ui = useTranslations('ResourceEpisodes');
  const locale = useLocale();
  const navigable = useIsPostPreviewNavigable();
  const { moderation, isOwnBlurred } = useEpisodeModeration(episode, isOnScreen);
  return (
    <ResourceModerationProvider value={moderation}>
      <ResourceAudioPlayer
        src={audioUrl}
        resource={episode.uri || audioUrl}
        // What a row its show blurs closes elsewhere is what the show's moderation let play
        // (`useCloseElsewhere`); one the episode's own label blurs closes the episode, whichever card started it.
        moderatedBy={show.uri}
        blurredBy={isOwnBlurred ? episode.uri : undefined}
        title={episode.name?.trim() || ui('episode')}
        date={formatFactDate(episode.published, locale)}
        length={formatDuration(episode.stream?.duration_s)}
        href={episode.uri ? getResourceRoute(episode.uri) : null}
        linkTarget={navigable ? undefined : '_blank'}
        from={show.name?.trim() || null}
        image={getEpisodeArtUrl(episode, show)}
        featured={featured}
        surface={surface}
        queue={queue}
        onStartable={onStartable}
        data-testid="resource-card-episode-audio"
      />
    </ResourceModerationProvider>
  );
}

/**
 * A show's latest episodes in its card, newest first: the newest as the lead row (its cover, its
 * title on up to two lines), then the next two (`CARD_EPISODES`), each a `ResourceEpisodeRow`, then
 * "All episodes", opening the show's page at its Episodes section. The list is the card's controls:
 * a press in it never opens the show's page, only an episode's or that link. It is the browser's media
 * session's queue: previous and next track play the row before and after the one playing.
 */
export function ResourceEpisodes({
  episodes,
  show,
  surface,
  isOnScreen = true,
}: {
  episodes: TPlayableEpisode[];
  show: TEpisodeShow;
  /** What the Play buttons sit on (`ResourceActions`' `surface`). */
  surface?: PostActionSurface;
  /** As the card's: the episodes' own tags are read once it is first on screen. Defaults to `true`. */
  isOnScreen?: boolean;
}) {
  const ui = useTranslations('ResourceEpisodes');
  const navigable = useIsPostPreviewNavigable();
  const shown = episodes.slice(0, CARD_EPISODES);
  // Each row's way to start its player, by the row's key (rows keep theirs when a new episode comes first):
  // the list is the media session's queue (previous and next track). `startable` re-renders the rows when a
  // row can be started or no longer, so only a row that can play is offered as previous or next.
  const starts = useRef(new Map<string, () => void>());
  const [startable, setStartable] = useState<ReadonlySet<string>>(() => new Set());
  const keyOf = ({ episode }: TPlayableEpisode) => `${episode.guid}|${episode.uri}`;
  const register = (key: string, start: (() => void) | undefined) => {
    if (start) starts.current.set(key, start);
    else starts.current.delete(key);
    setStartable((was) => {
      if (was.has(key) === Boolean(start)) return was;
      const next = new Set(was);
      if (start) next.add(key);
      else next.delete(key);
      return next;
    });
  };
  // The row before or after `index` as the list is now, when it can play.
  const neighbour = (index: number) => {
    const row = shown[index];
    const key = row ? keyOf(row) : null;
    return key && startable.has(key) ? () => starts.current.get(key)?.() : undefined;
  };

  return (
    <Container
      overrideDefaults
      data-resource-controls
      data-testid="resource-card-episodes"
      className="flex flex-col gap-3"
    >
      <ul aria-label={ui('latestEpisodes')} className="flex flex-col gap-3">
        {shown.map((row, index) => (
          <li key={keyOf(row)} data-testid="resource-card-episode" className="min-w-0">
            <ResourceEpisodeRow
              episode={row.episode}
              audioUrl={row.audioUrl}
              show={show}
              featured={index === 0}
              surface={surface}
              isOnScreen={isOnScreen}
              queue={{ previous: neighbour(index - 1), next: neighbour(index + 1) }}
              onStartable={(start) => register(keyOf(row), start)}
            />
          </li>
        ))}
      </ul>
      <Link
        href={`${getResourceRoute(show.uri)}#${EPISODES_ANCHOR}`}
        target={navigable ? undefined : '_blank'}
        rel={navigable ? undefined : 'noopener noreferrer'}
        overrideDefaults
        data-testid="resource-card-all-episodes"
        className="inline-flex w-fit items-center gap-0.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        {ui('allEpisodes')}
        <ChevronRight aria-hidden="true" className="size-4" />
      </Link>
    </Container>
  );
}
