'use client';

import { createContext, type ReactNode, useContext } from 'react';
import { Container } from '@/atoms/Container/Container';
import { useResourceLinkModeration } from '@/hooks/useResourceModeration/useResourceLinkModeration';
import type { UseResourceModerationResult } from '@/hooks/useResourceModeration/useResourceModeration.types';
import { ResourceMediaBlurred, useResourceMediaReveal } from './ResourceMediaBlurred';

/** No resource around (or no moderation): media shows as before. */
const CLEAR: UseResourceModerationResult = { status: 'clear', reveal: () => {} };

const ResourceModerationContext = createContext<UseResourceModerationResult | null>(null);

/**
 * The moderation of one resource (`useResourceModeration`, `useResourceLinkModeration`) for every piece of
 * media drawn below it: a card's thumbnail and large image, its post's media, a drawn player, its map, its
 * link preview's image (`ResourceMediaGate`, `useResourceMediaModeration`).
 */
export function ResourceModerationProvider({
  value,
  children,
}: {
  value: UseResourceModerationResult;
  children: ReactNode;
}) {
  return <ResourceModerationContext.Provider value={value}>{children}</ResourceModerationContext.Provider>;
}

interface ResourceModerationScopeProps {
  /** The link the footer reads the tags on (`getResourceTarget`'s `uri`); `null` reads nothing (clear). */
  uri: string | null;
  /** Its other spellings, read along as the footer reads them (`getResourceTarget`'s `spellings`). */
  spellings?: readonly string[];
  /** As the footer's: the tags are read once the card is first on screen (one shared read). */
  isOnScreen?: boolean;
  /** As the resource page's footer: the spellings read on a Nexus without `by_ids` too. */
  spellingsByUri?: boolean;
  /** The resource's own link (`getResourceOwnLink`), where a reveal is kept too. */
  own?: string | null;
  children: ReactNode;
}

/** `ResourceModerationProvider` with the link's own moderation (`useResourceLinkModeration`). */
export function ResourceModerationScope({
  uri,
  spellings,
  isOnScreen = true,
  spellingsByUri,
  own,
  children,
}: ResourceModerationScopeProps) {
  const moderation = useResourceLinkModeration(uri, { spellings, isOnScreen, spellingsByUri, own });
  return <ResourceModerationProvider value={moderation}>{children}</ResourceModerationProvider>;
}

/** The moderation of the resource the caller draws media for; `clear` outside any `ResourceModerationScope`. */
export function useResourceMediaModeration(): UseResourceModerationResult {
  return useContext(ResourceModerationContext) ?? CLEAR;
}

/** Whether a `ResourceModerationScope` is above: a surface with no scope of its own checks its link itself. */
export function useHasResourceModerationScope(): boolean {
  return useContext(ResourceModerationContext) !== null;
}

interface ResourceMediaGateProps {
  /** The media, rendered (and so asked for) only once the resource is `clear`. */
  children: ReactNode;
  /** The media's footprint, for the placeholder in its place. */
  className?: string;
  /** A small footprint: the overlay's icon alone. */
  compact?: boolean;
  /** Called on a reveal from this place (before the status clears): a press there is the media's own. */
  onReveal?: () => void;
  /** The media's address, where another may come in its place (`useResourceMediaReveal`'s `media`). */
  media?: string;
  'data-testid'?: string;
}

/**
 * The media of the resource around it, or, while it is `pending` or `blurred`, `ResourceMediaBlurred` at
 * its footprint: the media is not rendered, so nothing of it is asked for until the reveal. Revealed from
 * that place, the media comes in a box the focus moves to (`useResourceMediaReveal`).
 */
export function ResourceMediaGate({
  children,
  className,
  compact,
  onReveal,
  media,
  'data-testid': testId,
}: ResourceMediaGateProps) {
  const { status, reveal, mediaProps } = useResourceMediaReveal(useResourceMediaModeration(), undefined, media);
  if (status === 'clear') {
    if (mediaProps.tabIndex === undefined) return <>{children}</>;
    return (
      <Container overrideDefaults {...mediaProps} className="min-w-0 shrink-0 outline-none">
        {children}
      </Container>
    );
  }
  return (
    <ResourceMediaBlurred
      status={status}
      onReveal={() => {
        onReveal?.();
        reveal();
      }}
      compact={compact}
      className={className}
      data-testid={testId}
    />
  );
}
