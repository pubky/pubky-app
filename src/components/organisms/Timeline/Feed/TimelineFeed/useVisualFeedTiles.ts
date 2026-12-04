'use client';

import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { EnrichedPostDetails } from '@/application/moderation/moderation.types';
import { FileController } from '@/controllers/file/file';
import { ModerationController } from '@/controllers/moderation/moderation';
import { PostController } from '@/controllers/post/post';
import { getAttachmentPreviewUrl } from '@/libs/file/attachmentPreviewUrl';
import { Logger } from '@/libs/logger/logger';
import { isArticleCoverContentType, resolveArticleCover } from '@/libs/post/articleCover';
import { parseLockTeaserContent } from '@/libs/post/lockTeaser';
import { getFirstLinkUrl } from '@/libs/post/postLinkUrl';
import { getUrlHostLabel } from '@/libs/utils/urlToIcon';
import { isPostDeleted } from '@/libs/utils/utils';
import { parseVideoUrl } from '@/libs/utils/videoUrl';
import type { FileDetailsModelSchema } from '@/models/file/fileDetails.schema';
import { CompositeIdDomain } from '@/models/models.types';
import { buildCompositeIdFromPubkyUri, isV1Address } from '@/models/models.utils';
import { PostDetailsModel } from '@/models/post/details/postDetails';
import type { PostDetailsModelSchema } from '@/models/post/details/postDetails.schema';
import type { AttachmentConstructed } from '@/organisms/PostAttachments/PostAttachments.types';
import { FileVariant } from '@/services/nexus/file/file.types';
import { useLocalFilesStore } from '@/stores/localFiles/localFiles.store';
import {
  composeVisualRows,
  getVisualMediaKind,
  getVisualPendingOverflowFallbackIds,
  getVisualYouTubeThumbnailUrl,
  isVisualMediaContentType,
  parseMediaDimension,
  resolvePreferredVisualTileSize,
  resolveVisualTileSizeOptions,
  VISUAL_LINK_VIDEO_HEIGHT,
  VISUAL_LINK_VIDEO_WIDTH,
} from './TimelineFeedVisual.helpers';
import type { VisualPlaceholderKind, VisualTile } from './TimelineFeedVisual.types';
import {
  ensureVisualTileProbe,
  getVisualTilePreferredSizeFallback,
  getVisualTileProbeCacheEntry,
  setVisualTilePreferredSizeFallback,
} from './TimelineFeedVisualMedia.utils';

type VisualFeedSnapshot = {
  tiles: VisualTile[];
  missingFileUris: string[];
  /**
   * Posts that definitively carry no image/video media and no playable video
   * link, and are therefore invisible in the Visual layout. Only counted once
   * resolved: posts still fetching or awaiting file metadata are excluded so
   * the count never retracts. Deleted and not-found posts are excluded because they render as
   * placeholder tiles (Grid/List parity) rather than being hidden.
   */
  hiddenPostCount: number;
  /**
   * Posts whose details are neither in the local DB nor settled (their
   * ensure-fetch is still in flight). Consumers treat this as loading — only
   * a post that still has no row AFTER its fetch settled is "not found".
   */
  pendingDetailPostCount: number;
};

const EMPTY_SNAPSHOT: VisualFeedSnapshot = {
  tiles: [],
  missingFileUris: [],
  hiddenPostCount: 0,
  pendingDetailPostCount: 0,
};

/**
 * Deleted / not-found collection items render as placeholder cards so the item
 * count matches Grid and List (which show PostDeleted/PostMissing). Media
 * fields stay empty — rendering branches on `placeholderKind` before reading
 * them — and the geometry is fixed so placeholders never enter the probe flow:
 * smallest footprint preferred, any size allowed so the row packer can slot
 * them wherever they fit.
 */
/**
 * Articles carry inline body media in `attachments`, but only the cover is
 * tile-worthy media — inline media renders inside the article body, never as
 * standalone visual tiles. `resolveArticleCover` says where the cover is (the
 * envelope, or slot 0 of a 0.x article, whose row has to say it is an image
 * first: the tile loop checks the row). Non-articles pass through.
 */
function visualMediaAttachments(post: EnrichedPostDetails, attachments: readonly string[]): readonly string[] {
  if (post.kind !== 'long') return attachments;
  const { cover, coverCandidate } = resolveArticleCover({ content: post.content, attachments });
  const coverUri = cover ?? coverCandidate;
  return coverUri ? [coverUri] : [];
}

function buildPlaceholderTile(postId: string, placeholderKind: VisualPlaceholderKind, indexedAt = 0): VisualTile {
  return {
    id: `${postId}:placeholder:${placeholderKind}`,
    postId,
    placeholderKind,
    attachmentId: '',
    attachmentName: '',
    contentType: '',
    mediaKind: 'image',
    previewSrc: '',
    mainSrc: '',
    sizeOptions: ['square', 'medium', 'wide'],
    preferredSize: 'square',
    probeState: 'ready',
    isBlurred: false,
    content: '',
    indexedAt,
  };
}

function buildLocalTile(
  post: EnrichedPostDetails,
  attachment: AttachmentConstructed,
  index: number,
): VisualTile | null {
  if (!isVisualMediaContentType(attachment.type)) {
    return null;
  }

  const attachmentId = `${post.id}:local:${attachment.name}:${index}`;
  const mediaKind = getVisualMediaKind(attachment.type);
  const previewSrc = getAttachmentPreviewUrl(attachment);

  return {
    id: attachmentId,
    postId: post.id,
    attachmentId,
    attachmentName: attachment.name,
    contentType: attachment.type,
    mediaKind,
    previewSrc,
    mainSrc: attachment.urls.main,
    probeState: 'pending',
    isBlurred: post.is_blurred,
    content: post.content,
    indexedAt: post.indexed_at,
  };
}

function buildRemoteTile(post: EnrichedPostDetails, file: FileDetailsModelSchema): VisualTile | null {
  if (!isVisualMediaContentType(file.content_type)) {
    return null;
  }

  const metadataWidth = parseMediaDimension(file.metadata?.width);
  const metadataHeight = parseMediaDimension(file.metadata?.height);
  const mainSrc = FileController.getFileUrl({ fileId: file.id, uri: file.uri, variant: FileVariant.MAIN });
  const previewSrc =
    file.content_type === 'image/gif'
      ? mainSrc
      : FileController.getFileUrl({ fileId: file.id, uri: file.uri, variant: FileVariant.FEED });

  return {
    id: `${post.id}:${file.id}`,
    postId: post.id,
    attachmentId: file.id,
    attachmentName: file.name,
    contentType: file.content_type,
    mediaKind: getVisualMediaKind(file.content_type),
    previewSrc,
    mainSrc,
    metadataWidth,
    metadataHeight,
    probeState: metadataWidth && metadataHeight ? 'ready' : 'pending',
    isBlurred: post.is_blurred,
    content: post.content,
    indexedAt: post.indexed_at,
  };
}

/**
 * Tile for a post whose video is a link (YouTube, Vimeo, a direct video file)
 * rather than an attachment: the link its text is about, which is the one kind
 * inference classifies and PostLinkEmbeds plays. Null when that link is not a
 * playable video. Articles and collections store JSON and never embed a link.
 */
function buildLinkVideoTile(post: EnrichedPostDetails): VisualTile | null {
  if (post.kind === 'long' || post.kind === 'collection') {
    return null;
  }

  // A lock's content is its JSON teaser envelope; List and Grid embed the link in the teaser text.
  const text = post.lock ? (parseLockTeaserContent(post.content)?.teaser_description ?? '') : post.content;
  const url = getFirstLinkUrl(text);
  if (!url) {
    return null;
  }

  try {
    new URL(url);
  } catch {
    // PostLinkEmbeds embeds nothing for a link `new URL` cannot read, such as a protocol-relative `//host/clip.mp4`.
    return null;
  }

  const match = parseVideoUrl(url);
  if (!match) {
    return null;
  }

  // A file's sources are the link itself; the renderer plays it only once the server's guarded
  // preview reports a video, as List does.
  const [previewSrc, mainSrc] =
    match.provider === 'youtube'
      ? [getVisualYouTubeThumbnailUrl(match.videoId, 'hq720'), getVisualYouTubeThumbnailUrl(match.videoId, 'mqdefault')]
      : match.provider === 'file'
        ? [url, url]
        : ['', ''];

  return {
    id: `${post.id}:link:${url}`,
    postId: post.id,
    linkVideo: { provider: match.provider, hostLabel: getUrlHostLabel(url) ?? '', link: url },
    attachmentId: '',
    attachmentName: '',
    contentType: '',
    mediaKind: 'video',
    previewSrc,
    mainSrc,
    metadataWidth: VISUAL_LINK_VIDEO_WIDTH,
    metadataHeight: VISUAL_LINK_VIDEO_HEIGHT,
    probeState: 'ready',
    isBlurred: post.is_blurred,
    content: text,
    indexedAt: post.indexed_at,
  };
}

function resolveTileProbeState(tile: VisualTile): VisualTile {
  // Placeholder tiles mount with a resolved size; probing would misread their
  // empty media fields as a pending probe and stall the row packer.
  if (tile.placeholderKind) {
    return tile;
  }

  const cachedFallbackPreferredSize = getVisualTilePreferredSizeFallback(tile.id);

  if (tile.metadataWidth && tile.metadataHeight) {
    const sizeOptions = resolveVisualTileSizeOptions(
      tile.id,
      tile.metadataWidth,
      tile.metadataHeight,
      cachedFallbackPreferredSize,
    );

    return {
      ...tile,
      probeState: 'ready',
      sizeOptions,
      preferredSize: resolvePreferredVisualTileSize(
        tile.id,
        tile.metadataWidth,
        tile.metadataHeight,
        cachedFallbackPreferredSize,
      ),
    };
  }

  const cachedProbe = getVisualTileProbeCacheEntry(tile.id);

  if (cachedProbe?.status === 'ready' && cachedProbe.width && cachedProbe.height) {
    const sizeOptions = resolveVisualTileSizeOptions(
      tile.id,
      cachedProbe.width,
      cachedProbe.height,
      cachedFallbackPreferredSize,
    );

    return {
      ...tile,
      metadataWidth: cachedProbe.width,
      metadataHeight: cachedProbe.height,
      probeState: 'ready',
      sizeOptions,
      preferredSize: resolvePreferredVisualTileSize(
        tile.id,
        cachedProbe.width,
        cachedProbe.height,
        cachedFallbackPreferredSize,
      ),
    };
  }

  if (cachedProbe?.status === 'failed') {
    return {
      ...tile,
      probeState: 'failed',
      sizeOptions: [cachedFallbackPreferredSize ?? 'medium'],
      preferredSize: cachedFallbackPreferredSize ?? 'medium',
    };
  }

  return {
    ...tile,
    probeState: 'pending',
    sizeOptions: cachedFallbackPreferredSize
      ? [cachedFallbackPreferredSize, 'medium'].filter(
          (size, index, sizes): size is NonNullable<VisualTile['preferredSize']> => {
            return sizes.indexOf(size) === index;
          },
        )
      : undefined,
    preferredSize: cachedFallbackPreferredSize,
  };
}

export function useVisualFeedTiles({
  postIds,
  hasMore,
  showUnavailablePosts = false,
}: {
  postIds: string[];
  hasMore: boolean;
  /**
   * Render deleted / not-found posts as placeholder tiles instead of dropping
   * them. Single-collection feeds enable this for Grid/List count parity;
   * interactive feeds (Home/Search/Custom) keep the drop behavior.
   */
  showUnavailablePosts?: boolean;
}) {
  const localPostAttachments = useLocalFilesStore((state) => state.posts);
  const localArticleCovers = useLocalFilesStore((state) => state.articleCovers);
  const postIdsKey = React.useMemo(() => postIds.join('|'), [postIds]);
  const [, forceProbeRefresh] = React.useReducer((count) => count + 1, 0);
  // Post ids whose ensure-fetch has settled (success OR failure). The batch
  // equivalent of PostMain's `postDetails === null && !isLoading` missing
  // check: a post absent from the local DB counts as "not found" only once its
  // id lands here. Ids from earlier pages are deliberately kept on pagination.
  const [settledDetailPostIds, setSettledDetailPostIds] = React.useState<ReadonlySet<string>>(() => new Set());
  // File URIs whose metadata fetch has settled (success OR failure) — the file
  // equivalent of `settledDetailPostIds`. Nexus omits files it no longer serves
  // instead of marking them missing, so a URI that is still absent once its
  // fetch settled must stop reading as "still resolving": otherwise the flag
  // stays set for the life of the feed and its loading gates never open. The
  // marker only feeds `hasPendingFiles` — tiles are still built from whatever
  // rows exist, so metadata arriving later renders as usual.
  const [settledFileUris, setSettledFileUris] = React.useState<ReadonlySet<string>>(() => new Set());
  // URIs with a fetch in flight. Settlement is recorded per URI, not per
  // request, so overlapping snapshots cannot re-request the same URI.
  const inFlightFileUrisRef = React.useRef<Set<string>>(new Set());

  React.useEffect(() => {
    if (!postIdsKey) return;

    const requestedPostIds = postIdsKey.split('|');

    void Promise.all(
      requestedPostIds.map(async (postId) => {
        try {
          await PostController.getOrFetch({ compositeId: postId });
        } catch (error) {
          Logger.error('[VisualFeed] Failed to ensure post details', {
            postId,
            error,
          });
        } finally {
          // Settlement only matters where unavailable posts render as
          // placeholders; skip the state churn (and the liveQuery re-runs it
          // triggers) on feeds that drop them.
          if (showUnavailablePosts) {
            setSettledDetailPostIds((previous) => {
              if (previous.has(postId)) return previous;
              const next = new Set(previous);
              next.add(postId);
              return next;
            });
          }
        }
      }),
    );
  }, [postIdsKey, showUnavailablePosts]);

  const snapshot = useLiveQuery(
    async (): Promise<VisualFeedSnapshot> => {
      if (postIds.length === 0) {
        return EMPTY_SNAPSHOT;
      }

      const rawPosts = await PostDetailsModel.findByIdsPreserveOrder(postIds);
      const existingPosts = rawPosts.filter(Boolean) as PostDetailsModelSchema[];
      const enrichedPosts = await ModerationController.enrichPosts(existingPosts);
      const enrichedPostsById = new Map(enrichedPosts.map((post) => [post.id, post]));

      const missingFileUris = new Set<string>();
      const remoteAttachmentUris = Array.from(
        new Set(
          postIds.flatMap((postId) => {
            const localAttachments = localPostAttachments[postId];
            const post = enrichedPostsById.get(postId);

            if (!post || localAttachments?.length) {
              return [];
            }

            return visualMediaAttachments(post, post.attachments ?? []);
          }),
        ),
      );

      const remoteFiles = remoteAttachmentUris.length
        ? await FileController.getMetadata({ fileAttachments: remoteAttachmentUris })
        : [];
      // As `getMetadata` answers: a v1 attachment by URI, since one `owner:hash` key stands for every
      // `{hash}.{ext}` of the same bytes; a 0.x attachment by id, since its row stands however Nexus
      // spelled the row's `uri`.
      const remoteFilesByUri = new Map(remoteFiles.map((file) => [file.uri, file]));
      const remoteFilesById = new Map(remoteFiles.map((file) => [file.id, file]));

      let hiddenPostCount = 0;
      let pendingDetailPostCount = 0;
      // A post without visual media still gets a tile for its playable video
      // link; only a post with neither is hidden.
      const tilesWithoutMedia = (post: EnrichedPostDetails): VisualTile[] => {
        const linkTile = buildLinkVideoTile(post);
        if (linkTile) {
          return [linkTile];
        }
        hiddenPostCount += 1;
        return [];
      };
      const tiles = postIds.flatMap((postId) => {
        const post = enrichedPostsById.get(postId);
        if (!post) {
          if (!showUnavailablePosts) {
            return [];
          }
          if (settledDetailPostIds.has(postId)) {
            return [buildPlaceholderTile(postId, 'missing')];
          }
          pendingDetailPostCount += 1;
          return [];
        }

        if (isPostDeleted(post)) {
          return showUnavailablePosts ? [buildPlaceholderTile(postId, 'deleted', post.indexed_at)] : [];
        }

        // An article's local media is its cover entry alone (its inline entries are body media)
        const localAttachments =
          post.kind === 'long'
            ? localArticleCovers[postId] && [localArticleCovers[postId]]
            : localPostAttachments[postId];
        if (localAttachments?.length) {
          const postTiles = localAttachments.flatMap((attachment, index) => {
            const tile = buildLocalTile(post, attachment, index);
            return tile ? [tile] : [];
          });
          return postTiles.length > 0 ? postTiles : tilesWithoutMedia(post);
        }

        const attachmentUris = visualMediaAttachments(post, post.attachments ?? []);
        if (attachmentUris.length === 0) {
          return tilesWithoutMedia(post);
        }

        let hasUnresolvedFile = false;
        const postTiles = attachmentUris.flatMap((attachmentUri) => {
          const attachmentId = buildCompositeIdFromPubkyUri({ uri: attachmentUri, domain: CompositeIdDomain.FILES });
          // A URI the key builder refuses is one `getMetadata` never answers: skipped, not awaited.
          if (!attachmentId) {
            return [];
          }

          const file = isV1Address(attachmentUri)
            ? remoteFilesByUri.get(attachmentUri)
            : remoteFilesById.get(attachmentId);
          if (!file) {
            missingFileUris.add(attachmentUri);
            hasUnresolvedFile = true;
            return [];
          }

          // An article's one URI here is its cover, image-only (ADR-0023): a 0.x slot 0 whose row
          // says video is no cover, so no tile, where a video attachment of any other post is one.
          if (post.kind === 'long' && !isArticleCoverContentType(file.content_type)) {
            return [];
          }

          const tile = buildRemoteTile(post, file);
          return tile ? [tile] : [];
        });
        // While a file's metadata is unresolved the post waits: it may still
        // turn out to carry media, and attachments win over the link.
        return postTiles.length === 0 && !hasUnresolvedFile ? tilesWithoutMedia(post) : postTiles;
      });

      return {
        tiles,
        missingFileUris: Array.from(missingFileUris),
        hiddenPostCount,
        pendingDetailPostCount,
      };
    },
    // No default value: `undefined` marks the snapshot as still resolving, which
    // consumers must treat as loading — a fully-paged feed (hasMore false) would
    // otherwise flash its empty state for the frame(s) before the first
    // liveQuery emission, e.g. when a collection viewer switches to Visual.
    [postIdsKey, localPostAttachments, localArticleCovers, settledDetailPostIds, showUnavailablePosts],
  );
  const hasPendingSnapshot = snapshot === undefined;
  const missingFileUris = React.useMemo(() => snapshot?.missingFileUris ?? [], [snapshot?.missingFileUris]);
  const missingFileUrisKey = React.useMemo(() => missingFileUris.join('|'), [missingFileUris]);

  React.useEffect(() => {
    if (!missingFileUris.length) return;

    const requestedFileUris = missingFileUris.filter(
      (fileUri) => !settledFileUris.has(fileUri) && !inFlightFileUrisRef.current.has(fileUri),
    );
    if (!requestedFileUris.length) return;

    requestedFileUris.forEach((fileUri) => inFlightFileUrisRef.current.add(fileUri));

    void FileController.fetchFiles({ fileUris: requestedFileUris })
      .catch((error) => {
        Logger.error('[VisualFeed] Failed to fetch missing file metadata', {
          fileUris: requestedFileUris,
          error,
        });
      })
      .finally(() => {
        requestedFileUris.forEach((fileUri) => inFlightFileUrisRef.current.delete(fileUri));
        // Settle either way: a request that failed or came back without a row
        // has told the feed everything it can, and `hasPendingFiles` is a
        // loading gate. The URI stays in `missingFileUris` until a row lands,
        // so a later arrival still renders — it just no longer blocks the feed.
        setSettledFileUris((previous) => {
          if (requestedFileUris.every((fileUri) => previous.has(fileUri))) {
            return previous;
          }

          const next = new Set(previous);
          requestedFileUris.forEach((fileUri) => next.add(fileUri));
          return next;
        });
      });
  }, [missingFileUris, missingFileUrisKey, settledFileUris]);

  const tiles = (snapshot?.tiles ?? []).map(resolveTileProbeState);
  const pendingOverflowFallbackIds = React.useMemo(() => {
    const fallbackIds = getVisualPendingOverflowFallbackIds(tiles, hasMore ? undefined : 0);

    if (!hasMore || fallbackIds.length > 0 || tiles.length < 2) {
      return fallbackIds;
    }

    const firstPendingTileIndex = tiles.findIndex((tile) => tile.preferredSize === undefined);
    if (firstPendingTileIndex === -1 || firstPendingTileIndex > 1) {
      return fallbackIds;
    }

    return [
      ...fallbackIds,
      ...tiles
        .slice(firstPendingTileIndex, 2)
        .filter((tile) => tile.preferredSize === undefined)
        .map((tile) => tile.id),
    ];
  }, [tiles, hasMore]);
  const pendingOverflowFallbackIdSet = React.useMemo(
    () => new Set(pendingOverflowFallbackIds),
    [pendingOverflowFallbackIds],
  );

  React.useEffect(() => {
    if (!hasMore) return;
    pendingOverflowFallbackIds.forEach((tileId) => {
      setVisualTilePreferredSizeFallback(tileId, 'medium');
    });
  }, [pendingOverflowFallbackIds, hasMore]);

  const stabilizedTiles = React.useMemo(() => {
    return tiles.map((tile) => {
      if (!pendingOverflowFallbackIdSet.has(tile.id)) {
        return tile;
      }

      return {
        ...tile,
        preferredSize: tile.preferredSize ?? 'medium',
      };
    });
  }, [tiles, pendingOverflowFallbackIdSet]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;

    let isMounted = true;
    const pendingTiles = stabilizedTiles.filter((tile) => tile.probeState === 'pending');

    pendingTiles.forEach((tile) => {
      void ensureVisualTileProbe(tile).finally(() => {
        if (isMounted) {
          forceProbeRefresh();
        }
      });
    });

    return () => {
      isMounted = false;
    };
  }, [stabilizedTiles]);

  const firstPendingTileIndex = stabilizedTiles.findIndex((tile) => tile.preferredSize === undefined);
  const resolvedTiles =
    firstPendingTileIndex === -1 ? stabilizedTiles : stabilizedTiles.slice(0, Math.max(firstPendingTileIndex, 0));
  const { rows, tail } = composeVisualRows(
    resolvedTiles.filter((tile): tile is VisualTile & { preferredSize: NonNullable<VisualTile['preferredSize']> } => {
      return tile.preferredSize !== undefined;
    }),
    firstPendingTileIndex === -1 && !hasMore,
  );

  // Only file URIs whose fetch has not settled yet count as pending: a URI that
  // is still absent after its request came back has no row to wait for, and
  // gating on it would leave the feed on its skeleton with nothing in flight.
  const hasPendingFiles = missingFileUris.some((fileUri) => !settledFileUris.has(fileUri));

  return {
    rows,
    tail,
    tiles: stabilizedTiles,
    hasPendingSnapshot,
    hasPendingTiles: firstPendingTileIndex !== -1,
    hasPendingFiles,
    hasPendingPostDetails: (snapshot?.pendingDetailPostCount ?? 0) > 0,
    hiddenPostCount: snapshot?.hiddenPostCount ?? 0,
  };
}
