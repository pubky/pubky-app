import type { FeedName, FeedStats } from '@/libs/indexer/social';
import { formatCount } from '../network.format';
import { NetworkRow } from '../NetworkRow/NetworkRow';

const FEED_LABELS: Record<FeedName, string> = {
  me: 'Your posts',
  following: 'Following',
  friends: 'Friends',
  network: 'Network',
  all: 'All',
};

/** The posts each feed the app offers can show now, before filters. */
export function NetworkFeeds({ feeds }: { feeds: readonly FeedStats[] }) {
  const max = Math.max(0, ...feeds.map(({ posts }) => posts ?? 0));
  return (
    <dl className="flex w-full flex-col gap-4" data-testid="network-feeds">
      {feeds.map(({ feed, posts }) => (
        <NetworkRow
          key={feed}
          label={FEED_LABELS[feed]}
          value={posts === null ? 'Not loaded' : formatCount(posts)}
          amount={posts ?? 0}
          max={max}
        />
      ))}
    </dl>
  );
}
