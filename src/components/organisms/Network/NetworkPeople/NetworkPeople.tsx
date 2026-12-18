'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { PersonStats } from '@synonymdev/pubky-indexer/social';
import { CircleDashed, CircleSlash, Search } from 'lucide-react';
import { getProfileRoute, PROFILE_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Input } from '@/atoms/Input/Input';
import { FileController } from '@/controllers/file/file';
import { cn } from '@/libs/utils/utils';
import { AvatarWithFallback } from '@/organisms/AvatarWithFallback/AvatarWithFallback';
import { displayName, formatBytes, formatCount, plural, postsOf, tagsOf } from '../network.format';

const PAGE = 25;

type SortKey = 'size' | 'posts' | 'tags' | 'hop';

const SORTS: ReadonlyArray<{ key: SortKey; label: string }> = [
  { key: 'size', label: 'Size' },
  { key: 'posts', label: 'Posts' },
  { key: 'tags', label: 'Tags' },
  { key: 'hop', label: 'Hop' },
];

const compareBy: Record<SortKey, (a: PersonStats, b: PersonStats) => number> = {
  size: (a, b) => b.records.estimatedBytes - a.records.estimatedBytes,
  posts: (a, b) => postsOf(b.records) - postsOf(a.records),
  tags: (a, b) => tagsOf(b.records) - tagsOf(a.records),
  hop: (a, b) => a.hop - b.hop,
};

const STATE_WORDS = { partial: 'Files missing', unreachable: 'Unreachable' } as const;

function StateMark({ state }: { state: PersonStats['state'] }) {
  if (state === 'ok') return null;
  const Icon = state === 'unreachable' ? CircleSlash : CircleDashed;
  return (
    <span className="inline-flex items-center gap-1 text-muted-foreground">
      <Icon aria-hidden="true" className="size-3" />
      {STATE_WORDS[state]}
    </span>
  );
}

function PersonRow({ person, onNavigate }: { person: PersonStats; onNavigate?: () => void }) {
  const name = displayName(person);
  const posts = postsOf(person.records);
  const tags = tagsOf(person.records);
  return (
    <li>
      <Link
        href={getProfileRoute(PROFILE_ROUTES.PROFILE, person.user)}
        onClick={onNavigate}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-md px-2 py-2 transition-colors hover:bg-glass focus-visible:bg-glass focus-visible:outline-none md:grid-cols-[minmax(0,1fr)_4rem_4rem_5rem]"
        data-testid="network-person"
      >
        <span className="flex min-w-0 items-center gap-3">
          <AvatarWithFallback
            avatarUrl={FileController.getAvatarUrl(person.user)}
            name={name}
            fallbackSeed={person.user}
            size="md"
          />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold text-foreground" data-testid="network-person-name">
              {name}
            </span>
            <span className="flex min-w-0 items-center gap-1.5 truncate text-xs font-medium text-muted-foreground">
              <span>{`Hop ${person.hop}`}</span>
              {/* Each part its own span, so every separator sits in the same gap */}
              <span aria-hidden="true" className="md:hidden">
                {'·'}
              </span>
              <span className="tabular-nums md:hidden">{plural(posts, 'post', 'posts')}</span>
              <span aria-hidden="true" className="md:hidden">
                {'·'}
              </span>
              <span className="tabular-nums md:hidden">{plural(tags, 'tag', 'tags')}</span>
              <StateMark state={person.state} />
            </span>
          </span>
        </span>
        <span className="hidden text-right text-sm font-medium text-secondary-foreground tabular-nums md:block">
          {formatCount(posts)}
        </span>
        <span className="hidden text-right text-sm font-medium text-secondary-foreground tabular-nums md:block">
          {formatCount(tags)}
        </span>
        <span className="text-right text-sm font-semibold text-foreground tabular-nums">
          {formatBytes(person.records.estimatedBytes)}
        </span>
      </Link>
    </li>
  );
}

/** Every member, searchable by name or key and sortable, a page at a time so hundreds stay quick. */
export function NetworkPeople({ persons, onNavigate }: { persons: readonly PersonStats[]; onNavigate?: () => void }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('size');
  const [shown, setShown] = useState(PAGE);
  const needle = query.trim().toLowerCase();
  const matching = persons
    .filter(
      (person) => needle === '' || displayName(person).toLowerCase().includes(needle) || person.user.includes(needle),
    )
    .sort((a, b) => compareBy[sort](a, b) || displayName(a).localeCompare(displayName(b)));
  const visible = matching.slice(0, shown);
  return (
    <div className="flex w-full flex-col gap-4" data-testid="network-people">
      <div className="flex w-full flex-col gap-3 md:flex-row md:items-center">
        <div className="relative w-full md:flex-1">
          <Search
            aria-hidden="true"
            className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setShown(PAGE);
            }}
            placeholder={'Search by name or key'}
            aria-label={'Search people'}
            className="pl-9"
          />
        </div>
        <div role="group" aria-label={'Sort people by'} className="flex shrink-0 items-center gap-1">
          {SORTS.map(({ key, label }) => (
            <Button
              key={key}
              size="sm"
              variant={sort === key ? 'secondary' : 'ghost'}
              aria-pressed={sort === key}
              className={cn(sort !== key && 'text-muted-foreground')}
              onClick={() => setSort(key)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <div className="hidden grid-cols-[minmax(0,1fr)_4rem_4rem_5rem] gap-x-4 px-2 text-xs font-medium tracking-widest text-muted-foreground uppercase md:grid">
        <span>{'Person'}</span>
        <span className="text-right">{'Posts'}</span>
        <span className="text-right">{'Tags'}</span>
        <span className="text-right">{'Size'}</span>
      </div>
      {visible.length === 0 ? (
        <p className="px-2 text-sm font-medium text-muted-foreground">{'Nobody matches.'}</p>
      ) : (
        <ul className="-mt-2 flex w-full flex-col">
          {visible.map((person) => (
            <PersonRow key={person.user} person={person} onNavigate={onNavigate} />
          ))}
        </ul>
      )}
      <div className="flex w-full items-center justify-between gap-4 px-2">
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {`Showing ${formatCount(visible.length)} of ${formatCount(matching.length)}`}
        </span>
        {matching.length > visible.length && (
          <Button size="sm" variant="secondary" onClick={() => setShown(shown + PAGE)}>
            {'Show more'}
          </Button>
        )}
      </div>
    </div>
  );
}
