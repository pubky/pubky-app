'use client';

import { ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { getResourceRoute } from '@/app/routes';
import { Container } from '@/atoms/Container/Container';
import { Link } from '@/atoms/Link/Link';
import { getResourceImageUrl } from '@/libs/image/resourceImage';
import { useIsPostPreviewNavigable } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { ResourceAudioPlayer } from '@/molecules/ResourcePlayer/ResourceAudioPlayer';
import type { PostActionSurface } from '@/organisms/PostActionsBar/PostActionButton';
import { IMAGE_EPISODE_MAX_LENGTH } from '@/pipes/image/image.validators';
import type { TPinakesEpisode } from '@/services/pinakes/pinakes.types';
import { EPISODES_ANCHOR, getHttpUrl, type TPlayableEpisode } from './ResourceCard.utils';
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
}

/**
 * One of a show's episodes as a row (`ResourceAudioPlayer`): Play, its title (opening the episode's
 * own resource page, as does a press anywhere on the row but Play; in a new tab where links may not
 * navigate), its date and length. Play plays it in place, in the app's player, as the show's.
 */
export function ResourceEpisodeRow({ episode, audioUrl, show, featured = false, surface }: ResourceEpisodeRowProps) {
  const ui = useTranslations('ResourceEpisodes');
  const locale = useLocale();
  const navigable = useIsPostPreviewNavigable();
  return (
    <ResourceAudioPlayer
      src={audioUrl}
      resource={episode.uri || audioUrl}
      // The moderation around a row is its show's, not the episode's own.
      moderatedBy={show.uri}
      title={episode.name?.trim() || ui('episode')}
      date={formatFactDate(episode.published, locale)}
      length={formatDuration(episode.stream?.duration_s)}
      href={episode.uri ? getResourceRoute(episode.uri) : null}
      linkTarget={navigable ? undefined : '_blank'}
      from={show.name?.trim() || null}
      image={getEpisodeArtUrl(episode, show)}
      featured={featured}
      surface={surface}
      data-testid="resource-card-episode-audio"
    />
  );
}

/**
 * A show's latest episodes in its card, newest first: the newest as the lead row (its cover, its
 * title on up to two lines), then the next two (`CARD_EPISODES`), each a `ResourceEpisodeRow`, then
 * "All episodes", opening the show's page at its Episodes section. The list is the card's controls:
 * a press in it never opens the show's page, only an episode's or that link.
 */
export function ResourceEpisodes({
  episodes,
  show,
  surface,
}: {
  episodes: TPlayableEpisode[];
  show: TEpisodeShow;
  /** What the Play buttons sit on (`ResourceActions`' `surface`). */
  surface?: PostActionSurface;
}) {
  const ui = useTranslations('ResourceEpisodes');
  const navigable = useIsPostPreviewNavigable();
  const shown = episodes.slice(0, CARD_EPISODES);

  return (
    <Container
      overrideDefaults
      data-resource-controls
      data-testid="resource-card-episodes"
      className="flex flex-col gap-3"
    >
      <ul aria-label={ui('latestEpisodes')} className="flex flex-col gap-3">
        {shown.map(({ episode, audioUrl }, index) => (
          <li key={`${episode.guid}|${episode.uri}`} data-testid="resource-card-episode" className="min-w-0">
            <ResourceEpisodeRow
              episode={episode}
              audioUrl={audioUrl}
              show={show}
              featured={index === 0}
              surface={surface}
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
