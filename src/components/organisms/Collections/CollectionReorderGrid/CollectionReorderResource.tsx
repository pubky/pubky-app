'use client';

import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { usePinakesCard } from '@/hooks/usePinakesCard/usePinakesCard';
import { usePubkyAppFile } from '@/hooks/usePubkyAppFile/usePubkyAppFile';
import { useUserDetails } from '@/hooks/useUserDetails/useUserDetails';
import { isExternalParentUri } from '@/libs/post/externalParent';
import { getPubkyAppTarget, isPubkyAppAddress } from '@/libs/pubkyApp/pubkyAppTarget';
import { formatPublicKey, resolveUserDisplayName } from '@/libs/utils/utils';
import {
  getAlsoOnName,
  getDisplayLink,
  getHttpUrl,
  getPubkyObjectApp,
} from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceRowContent } from '@/molecules/ResourceCard/ResourceRowContent';

interface CollectionReorderResourceProps {
  /** A collection item that is no post (`isResourceItemUri`): a web link, an identifier, a Pubky object. */
  uri: string;
}

/**
 * A collection item that is no post, in the reorder grid: a compact row that names it, on the post
 * card's surface, so the owner can tell the links they drag apart. A pubky.app file is named by its
 * file and a profile by its user (`ProfileRow`); any other item is an external resource.
 */
export function CollectionReorderResource({ uri }: CollectionReorderResourceProps) {
  const target = getPubkyAppTarget(uri);
  if (target?.kind === 'file') return <FileRow uri={uri} fileUri={target.uri} />;
  if (target?.kind === 'user') return <ProfileRow uri={uri} userId={target.userId} />;
  return <ExternalRow uri={uri} />;
}

/**
 * A profile's row: the user's name once their profile is read, their shortened key until then and when
 * they have none, as a user is named anywhere (`ResourceFileOwner`). Its note says "Profile" and, next
 * to a name, the shortened key, so two profiles are told apart, two of one name too.
 */
function ProfileRow({ uri, userId }: CollectionReorderResourceProps & { userId: string }) {
  const ui = useTranslations('CollectionReorderResource');
  const { userDetails } = useUserDetails(userId);
  const key = formatPublicKey({ key: userId });
  const userName = resolveUserDisplayName(userDetails).trim();
  return <Row uri={uri} name={userName || key} note={userName ? ui('profileKey', { key }) : ui('profile')} />;
}

/**
 * An external resource's row. Its name is the one Pinakes has for it, else what the collection page's
 * row names it by: a web link as written (without its scheme), a Pubky object by its app, an
 * identifier by its text. Its note is a web link's site, a Pubky object's app or the identifier,
 * left out when it is the name already. Without Pinakes nothing is asked and the link names itself.
 */
function ExternalRow({ uri }: CollectionReorderResourceProps) {
  const isWebLink = getHttpUrl(uri) !== null;
  // Pinakes reads a web link, another Pubky app's object and an identifier a post may name, nothing else.
  const hasCardToRead =
    isWebLink || (uri.startsWith('pubky://') && !isPubkyAppAddress(uri)) || isExternalParentUri(uri);
  const { data: card } = usePinakesCard(hasCardToRead ? uri : null);
  const app = getPubkyObjectApp(uri);
  const link = getDisplayLink(uri);
  const name = card?.name?.trim() || (isWebLink ? link : (app ?? link));
  const note = isWebLink ? getAlsoOnName({ uri, site: card?.site }) : (app ?? link);
  return <Row uri={uri} name={name} note={note === name ? null : note} />;
}

/** A pubky.app file's row: the file's name once it is read, "File" until then and when Nexus has none. */
function FileRow({ uri, fileUri }: CollectionReorderResourceProps & { fileUri: string }) {
  const fileText = useTranslations('ResourceFileCard');
  const { file } = usePubkyAppFile(fileUri);
  const fileName = file?.name?.trim() || null;
  return <Row uri={uri} name={fileName ?? fileText('file')} note={fileName ? fileText('file') : null} />;
}

function Row({ uri, name, note }: { uri: string; name: string; note: string | null }) {
  return (
    <Container
      overrideDefaults
      className="flex min-w-0 items-center gap-2 rounded-md bg-card p-4 text-sm"
      data-testid="collection-reorder-resource"
    >
      <ResourceRowContent uri={uri} name={name} note={note} />
    </Container>
  );
}
