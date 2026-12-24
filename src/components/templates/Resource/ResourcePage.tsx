'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { MOBILE_FAB_CLEARANCE_CLASS } from '@/config/layoutClasses';
import { isPinakesConfigured } from '@/config/pinakes';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { useResourceReplies } from '@/hooks/useResourceReplies/useResourceReplies';
import { isPubkyAppAddress } from '@/libs/pubkyApp/pubkyAppTarget';
import { getResourceOwnLink, getResourceTarget } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceModerationScope } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { PostPageLayout } from '@/organisms/PostPageShell/PostPageLayout';
import { ResourceDetails } from '@/organisms/ResourceDetails/ResourceDetails';
import { getThreadUri } from '@/organisms/ResourceDetails/ResourceDetails.utils';
import { isPodcastShow, ResourceEpisodesSection } from '@/organisms/ResourceDetails/ResourceEpisodesSection';
import { ResourceSidebar } from '@/organisms/ResourceDetails/ResourceSidebar';

interface ResourcePageProps {
  /** The link the page is for (`?uri=`), or `null` when none was given. */
  uri: string | null;
}

/**
 * Template for an external resource's page (`/resource?uri=…`), laid out as a single post's page
 * ({@link PostPageLayout}): the resource's card where the post stands, its sidebar cards (Also on,
 * Similar) above the post page's Participants and Feedback. Below `lg` they follow the card inline,
 * since the mobile header's right button is "Join Pubky" for visitors. A podcast show's episodes
 * come last (`ResourceEpisodesSection`), since their list reads on as it scrolls; they are under the
 * show's moderation, as its card is (`ResourceModerationScope`).
 *
 * A link Pinakes does not know is sent to be read when its page opens (`POST /v1/resolve`): the page
 * shows the card's skeleton and the thread meanwhile, the card once Pinakes has read it, and the link
 * itself with its footer once Pinakes refused or gave up. A pubky.app file's page shows the file
 * (`ResourceFileCard`), with no read of Pinakes; a pubky.app post or profile never gets here (the
 * route sends it to its own page).
 */
export function ResourcePage({ uri }: ResourcePageProps) {
  // A failed read is not cached: a new attempt remounts the read and asks again.
  const [attempt, setAttempt] = useState(0);

  return <ResourcePageRead key={`${uri}:${attempt}`} uri={uri} onRetry={() => setAttempt((value) => value + 1)} />;
}

/** One read of the link's card, for the body and the sidebar cards alike. */
function ResourcePageRead({ uri, onRetry }: ResourcePageProps & { onRetry: () => void }) {
  // A link Pinakes does not know yet is read on opening its page (`resolve`); a pending card is read
  // again until it settles (`recheck`). Nothing in pubky.app's own trees is read from Pinakes, which
  // reads none of it: a file's page shows the file (`ResourceDetails`).
  const isPubkyApp = uri !== null && isPubkyAppAddress(uri);
  const read = usePinakesCard(isPubkyApp ? null : uri, { resolve: true, recheck: true });
  const card = read.data;
  useResourceTitle(card?.name);
  // One read of the replies for the thread under the card and the Participants panel.
  const threadUri = getThreadUri(uri, read, isPinakesConfigured());
  // The thread is on the link to act on; the replies to its other spellings are its own too.
  const target = uri ? getResourceTarget(card, uri) : null;
  const spellings = target?.spellings;
  const replies = useResourceReplies(threadUri, { spellings });
  // The right column's copy has the Feedback card and the page's one `#other-dates` anchor
  const sidebar = (isRightColumn: boolean) => (
    <ResourceSidebar
      card={card}
      uri={threadUri}
      spellings={spellings}
      replyIds={replies.replyIds}
      showFeedback={isRightColumn}
      hasDatesAnchor={isRightColumn}
    />
  );

  return (
    <PostPageLayout
      rightSidebarContent={sidebar(true)}
      rightDrawerContent={card || threadUri ? sidebar(false) : null}
      showRightMobileButton={false}
      className={`${MOBILE_FAB_CLEARANCE_CLASS} lg:pb-12`}
    >
      <ResourceDetails uri={uri} read={read} onRetry={onRetry} replies={replies} />
      {(card || threadUri) && (
        <Container overrideDefaults data-testid="resource-sidebar-inline" className="mt-6 lg:hidden">
          {sidebar(false)}
        </Container>
      )}
      {/* A show's episodes, last: the list reads on as it scrolls, as a feed. Its rows are held by the
          show's moderation, as the card's latest episodes are: the footer's tags again (the same link,
          spellings and reads, so one shared read) and the same stored record and reveal. */}
      {card && target && isPodcastShow(card) && (
        <ResourceModerationScope
          uri={target.uri}
          spellings={target.spellings}
          spellingsByUri
          own={getResourceOwnLink(card)}
        >
          <ResourceEpisodesSection card={card} />
        </ResourceModerationScope>
      )}
    </PostPageLayout>
  );
}

/**
 * Names the tab after the resource once its card is read ("Kind of Blue - Pubky App", with the app's
 * title suffix: `metadata.title` of the route is "External resource - Pubky App"), so tabs and
 * history entries tell resources apart; the route's own title comes back on leaving.
 */
function useResourceTitle(name: string | null | undefined) {
  const ui = useTranslations('ResourcePage');
  const title = name?.trim();
  const own = title ? ui('titlePubkyApp', { title }) : null;
  useEffect(() => {
    if (!own) return;
    const previous = document.title;
    document.title = own;
    return () => {
      // After a client navigation the next route may have set its title already: keep that one.
      if (document.title === own) document.title = previous;
    };
  }, [own]);
}
