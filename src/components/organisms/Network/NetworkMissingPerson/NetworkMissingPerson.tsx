'use client';

import { type ReactNode, useState } from 'react';
import Link from 'next/link';
import type { HomeserverFacts } from '@synonymdev/pubky-indexer';
import type { SocialPost } from '@synonymdev/pubky-indexer/social';
import { ChevronDown, Copy, MegaphoneOff, RotateCw, UserMinus, UserPlus, UserRound } from 'lucide-react';
import { getProfileRoute, POST_ROUTES, PROFILE_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/atoms/Collapsible/Collapsible';
import { FileController } from '@/controllers/file/file';
import { IndexerController } from '@/controllers/indexer/indexer';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard/useCopyToClipboard';
import { useFollowUser } from '@/hooks/useFollowUser/useFollowUser';
import { cn, withPubkyPrefix } from '@/libs/utils/utils';
import { AvatarWithFallback } from '@/organisms/AvatarWithFallback/AvatarWithFallback';
import { formatDate, formatRelative, plural, shortKey } from '../network.format';
import {
  followLine,
  heldSince,
  lastLine,
  type MissingPerson,
  sourceLine,
  tieLine,
  triesLine,
  unfollowedLine,
} from '../network.missing';
import { NetworkAction } from '../NetworkAction/NetworkAction';
import { usePending } from '../usePending';

/** Replies listed before "Show all". */
const REPLIES_SHOWN = 3;
/** Characters of a reply shown as its link. */
const EXCERPT = 60;

const excerpt = (post: SocialPost): string => {
  const text = post.data.content.replace(/\s+/g, ' ').trim();
  if (text === '') return 'Your reply';
  return text.length > EXCERPT ? `${text.slice(0, EXCERPT - 1)}…` : text;
};

const postRoute = (author: string, postId: string) => `${POST_ROUTES.POST}/${author}/${postId}`;

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-xs leading-4 font-medium tracking-widest text-muted-foreground uppercase">{title}</h3>
      <ul className="flex flex-col gap-1.5 text-sm leading-5 text-secondary-foreground">{children}</ul>
    </div>
  );
}

const linkClass =
  'font-medium text-foreground underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none';

interface NetworkMissingPersonProps {
  person: MissingPerson;
  seed: string;
  nameOf: (user: string) => string;
  nowMs: number;
  /** Lookup relays this device asks. */
  relays: number;
  homeserver: HomeserverFacts | null;
  online: boolean;
  defaultOpen: boolean;
  muting: boolean;
  onMute: () => void;
}

/**
 * One person the last sync could not read: who they are to the account in two lines, and, opened, how they are tied to
 * it, what the account did with their content as far as this device holds it, how reading them goes, what can be
 * done, and the raw facts for a developer.
 */
export function NetworkMissingPerson({
  person,
  seed,
  nameOf,
  nowMs,
  relays,
  homeserver,
  online,
  defaultOpen,
  muting,
  onMute,
}: NetworkMissingPersonProps) {
  const { missing, ties } = person;
  const { user } = missing;
  const shown = person.name ?? shortKey(user);
  const [open, setOpen] = useState(defaultOpen);
  const [allReplies, setAllReplies] = useState(false);
  const [trying, tryAgain] = usePending();
  const { toggleFollow, isUserLoading } = useFollowUser();
  const { copyToClipboard } = useCopyToClipboard({ kind: 'pubky' });
  // What the account just did here, shown until the index's own records say the same.
  const [followedHere, setFollowedHere] = useState<boolean | null>(null);
  const followed = followedHere ?? ties?.followed ?? false;
  const unfollowedHere = followedHere === false && ties?.followed !== false;
  const follow = ties === null ? null : followLine(ties);
  const source = sourceLine(missing, { relays, homeserver, nowMs });
  const replies = ties?.replies ?? [];
  const followers = ties?.followers ?? [];
  const named = followers.slice(0, 2);
  const rest = followers.length - named.length;
  const profileTags = ties?.tags.filter(({ postId }) => postId === null) ?? [];
  const postTags = ties?.tags.filter(({ postId }) => postId !== null) ?? [];
  const toggle = async () => {
    if (await toggleFollow(user, followed)) setFollowedHere(!followed);
  };
  return (
    <li data-testid="network-missing-person" data-user={user} data-reason={missing.reason}>
      <Collapsible open={open} onOpenChange={setOpen} data-testid="network-missing-person-fold">
        <CollapsibleTrigger
          className="flex w-full cursor-pointer items-center gap-3 rounded-md py-3 text-left focus-visible:outline-2 focus-visible:outline-ring"
          data-testid="network-missing-person-toggle"
        >
          <AvatarWithFallback
            avatarUrl={FileController.getAvatarUrl(user)}
            name={shown}
            fallbackSeed={user}
            size="md"
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-sm font-semibold text-foreground" data-testid="network-missing-name">
              {shown}
            </span>
            <span className="text-xs leading-4 font-medium text-secondary-foreground" data-testid="network-missing-tie">
              {unfollowedHere ? 'You unfollowed them' : tieLine(ties, nameOf)}
            </span>
            <span className="text-xs leading-4 font-medium text-muted-foreground" data-testid="network-missing-last">
              {lastLine(ties, nowMs)}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-5 pb-4 pl-13" data-testid="network-missing-details">
          <Block title="Your connection">
            {unfollowedHere && <li>{unfollowedLine(ties, nameOf)}</li>}
            {!unfollowedHere && follow !== null && <li data-testid="network-missing-follow">{follow}</li>}
            {followers.length > 0 && (
              <li data-testid="network-missing-followers">
                {'Followed by '}
                {named.map((follower, i) => (
                  <span key={follower}>
                    {i > 0 && (i === named.length - 1 && rest === 0 ? ' and ' : ', ')}
                    <Link href={getProfileRoute(PROFILE_ROUTES.PROFILE, follower)} className={linkClass}>
                      {nameOf(follower)}
                    </Link>
                  </span>
                ))}
                {rest > 0 && ` and ${plural(rest, 'other', 'others')}`}
                {' in your network'}
              </li>
            )}
            {ties?.followsYou && <li>{'They follow you'}</li>}
            {ties === null ? (
              <li>{'Not known on this device'}</li>
            ) : (
              follow === null && followers.length === 0 && !unfollowedHere && <li>{tieLine(ties, nameOf)}</li>
            )}
          </Block>
          {ties !== null && (
            <Block title="What you did">
              {replies.length > 0 && (
                <li data-testid="network-missing-replies">
                  {replies.length === 1 ? 'You replied to them once:' : `You replied to them ${replies.length} times:`}
                  <ul className="mt-1 flex flex-col gap-1">
                    {(allReplies ? replies : replies.slice(0, REPLIES_SHOWN)).map((reply) => (
                      <li key={reply.postId} className="flex min-w-0 gap-2">
                        <Link href={postRoute(seed, reply.postId)} className={cn(linkClass, 'min-w-0 truncate')}>
                          {excerpt(reply)}
                        </Link>
                        <span className="shrink-0 text-muted-foreground">{formatDate(reply.createdAtMs)}</span>
                      </li>
                    ))}
                  </ul>
                  {replies.length > REPLIES_SHOWN && (
                    <button
                      type="button"
                      className={cn(linkClass, 'mt-1 cursor-pointer')}
                      onClick={() => setAllReplies(!allReplies)}
                    >
                      {allReplies ? 'Show fewer' : `Show all ${replies.length}`}
                    </button>
                  )}
                </li>
              )}
              {ties.shares.length > 0 && (
                <li>
                  {`You shared ${plural(ties.shares.length, 'post', 'posts')} of theirs, last on `}
                  <Link href={postRoute(seed, ties.shares[0].postId)} className={linkClass}>
                    {formatDate(ties.shares[0].createdAtMs)}
                  </Link>
                </li>
              )}
              {ties.mentions.length > 0 && (
                <li>
                  {`You mentioned them in ${plural(ties.mentions.length, 'post', 'posts')}, last on `}
                  <Link href={postRoute(seed, ties.mentions[0].postId)} className={linkClass}>
                    {formatDate(ties.mentions[0].createdAtMs)}
                  </Link>
                </li>
              )}
              {profileTags.length > 0 && (
                <li data-testid="network-missing-profile-tags">
                  {`You tagged their profile ${profileTags.map(({ label }) => label).join(', ')}`}
                </li>
              )}
              {postTags.map((tag) => (
                <li key={`${tag.postId}/${tag.label}`} data-testid="network-missing-post-tag">
                  {'You tagged '}
                  <Link href={postRoute(user, tag.postId ?? '')} className={linkClass}>
                    {'their post'}
                  </Link>
                  {` ${tag.label}${tag.atMs === null ? '' : ` on ${formatDate(tag.atMs)}`}`}
                </li>
              ))}
              {ties.last === null && replies.length === 0 && ties.tags.length === 0 && (
                <li data-testid="network-missing-nothing">{lastLine(ties, nowMs)}</li>
              )}
              {ties.last !== null && (
                <li className="text-xs text-muted-foreground">{`Counted from your posts and tags ${heldSince(ties.held)}.`}</li>
              )}
            </Block>
          )}
          <Block title="Reading them">
            <li data-testid="network-missing-tries">{triesLine(missing, nowMs)}</li>
            {source !== null && <li data-testid="network-missing-source">{source}</li>}
          </Block>
          <div className="flex flex-wrap gap-2" data-testid="network-missing-actions">
            <NetworkAction
              busy={trying}
              disabled={!online}
              icon={<RotateCw />}
              label="Try again"
              busyLabel="Trying"
              aria-label={`Try ${shown} again`}
              onClick={() => tryAgain(() => IndexerController.retryLocalIndexUsers([user]))}
              data-testid="network-missing-retry"
            />
            {(followed || unfollowedHere) && (
              <NetworkAction
                busy={isUserLoading(user)}
                icon={followed ? <UserMinus /> : <UserPlus />}
                label={followed ? 'Unfollow' : 'Follow again'}
                busyLabel={followed ? 'Unfollowing' : 'Following'}
                onClick={() => void toggle()}
                data-testid="network-missing-follow-toggle"
              />
            )}
            <NetworkAction
              busy={muting}
              icon={<MegaphoneOff />}
              label="Mute"
              busyLabel="Muting"
              title="Stop looking them up on all your devices. Their posts stay hidden."
              onClick={onMute}
              data-testid="network-missing-mute"
            />
            <Button
              size="sm"
              variant="outline"
              className="border-border text-foreground max-lg:h-11"
              onClick={() => void copyToClipboard(withPubkyPrefix(user))}
              data-testid="network-missing-copy"
            >
              <Copy />
              {'Copy pubky'}
            </Button>
            <Button size="sm" variant="outline" className="border-border text-foreground max-lg:h-11" asChild>
              <Link href={getProfileRoute(PROFILE_ROUTES.PROFILE, user)} data-testid="network-missing-profile">
                <UserRound />
                {'Profile'}
              </Link>
            </Button>
          </div>
          <p className="-mt-2 text-xs leading-4 text-muted-foreground">
            {'Mute stops looking them up on all your devices and keeps their posts hidden.'}
          </p>
          <details className="text-xs text-muted-foreground" data-testid="network-missing-developer">
            <summary className="cursor-pointer font-medium">{'Developer details'}</summary>
            <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 font-mono">
              <dt>{'pubky'}</dt>
              <dd className="[overflow-wrap:anywhere]">{user}</dd>
              <dt>{'reason'}</dt>
              <dd>{missing.reason}</dd>
              {missing.homeserver !== null && (
                <>
                  <dt>{'homeserver'}</dt>
                  <dd className="[overflow-wrap:anywhere]">{missing.homeserver}</dd>
                </>
              )}
              {missing.previous !== undefined && (
                <>
                  <dt>{'previous'}</dt>
                  <dd className="[overflow-wrap:anywhere]">{missing.previous}</dd>
                </>
              )}
              {missing.error !== null && (
                <>
                  <dt>{'error'}</dt>
                  <dd className="[overflow-wrap:anywhere]">{missing.error}</dd>
                </>
              )}
              <dt>{'tried'}</dt>
              <dd>{new Date(missing.triedAt).toISOString()}</dd>
              <dt>{'next'}</dt>
              <dd>{missing.retryAt === null ? 'next sync' : new Date(missing.retryAt).toISOString()}</dd>
              {homeserver !== null && (
                <>
                  <dt>{'answered'}</dt>
                  <dd>
                    {homeserver.lastReadAt === null ? 'not this session' : formatRelative(homeserver.lastReadAt, nowMs)}
                  </dd>
                </>
              )}
            </dl>
          </details>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}
