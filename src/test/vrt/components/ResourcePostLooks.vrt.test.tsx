import type { ComponentType } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import type { TResourcePost } from '@/molecules/ResourceCard/ResourcePost';
import { findTextLinks } from '@/molecules/ResourceCard/ResourcePost.utils';
import {
  BlueskyPostLook,
  InstagramPostLook,
  MastodonPostLook,
  type PostLookProps,
  XPostLook,
} from '@/molecules/ResourceCard/ResourcePostLooks';
import deskUrl from '@/test/vrt/images/vrt-visual-desk.webp?url';
import goldenHourUrl from '@/test/vrt/images/vrt-visual-golden-hour.webp?url';
import noteUrl from '@/test/vrt/images/vrt-visual-note.webp?url';
import signalsUrl from '@/test/vrt/images/vrt-visual-signals.webp?url';
import { matchVrtFrameScreenshot, preloadImages, renderForVRT } from '@/test-utils/vrt';
import { VRT_VIEWPORT_DESKTOP, VRT_VIEWPORT_MOBILE } from '@/test-utils/vrt.viewports';

// A look writes its date in the viewer's time zone: pinned, so a capture reads the same on every runner.
vi.mock('@/molecules/ResourceCard/ResourcePost.utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/molecules/ResourceCard/ResourcePost.utils')>();
  return {
    ...actual,
    formatPostDate: (value: string | null | undefined, style: 'time' | 'day' | 'full', locale: string) =>
      actual.formatPostDate(value, style, locale, 'UTC'),
  };
});

/** The posts' media: warmed before a render, so a tile's cold fetch cannot race the first paint. */
const IMAGES = [goldenHourUrl, deskUrl, noteUrl, signalsUrl];

const TEXT = 'Field notes from the weekend, with the full write-up: https://notes.example/field-notes';

/** A photo of the post: a local image, where the app draws one from its image route. */
const photo = (src: string, width: number, height: number, alt: string) => ({
  kind: 'photo' as const,
  src,
  width,
  height,
  alt,
  videoUrl: null,
});

/** A fictional post as `getResourcePost` gives it to a look; no picture, so the author's initial shows. */
const post = (network: TResourcePost['network'], extra: Partial<TResourcePost> = {}): TResourcePost => ({
  network,
  text: TEXT,
  entities: findTextLinks(TEXT),
  authorName: 'Alice Example',
  handle: 'alice',
  avatar: null,
  verified: false,
  verifiedType: null,
  avatarSquare: false,
  authorUrl: 'https://social.example/alice',
  url: 'https://social.example/alice/1',
  published: '2026-11-09T16:33:00.000Z',
  media: [],
  quoted: null,
  counts: { likes: 3600, replies: 22, reposts: 5 },
  language: 'en',
  contentWarning: null,
  sensitive: false,
  fromPost: true,
  ...extra,
});

const QUOTED = post('x', {
  text: 'The first notes, from last spring.',
  entities: [],
  authorName: 'Bob Example',
  handle: 'bob',
  verified: true,
  verifiedType: 'business',
  url: 'https://social.example/bob/2',
  counts: null,
});

const LOOKS: [string, ComponentType<PostLookProps>, TResourcePost, string][] = [
  [
    'x',
    XPostLook,
    post('x', {
      verified: true,
      verifiedType: 'blue',
      media: [photo(goldenHourUrl, 16, 9, 'A field at golden hour')],
      quoted: QUOTED,
    }),
    'X',
  ],
  [
    'mastodon',
    MastodonPostLook,
    post('mastodon', {
      handle: 'alice@social.example',
      url: 'https://social.example/@alice/1',
      media: [photo(deskUrl, 4, 3, 'A desk'), photo(noteUrl, 4, 3, 'A note')],
    }),
    'Mastodon',
  ],
  [
    'bluesky',
    BlueskyPostLook,
    post('bluesky', {
      handle: 'alice.example',
      verified: true,
      // A video: its still with Bluesky's play glyph; nothing plays before a press.
      media: [
        {
          kind: 'video',
          src: signalsUrl,
          width: 16,
          height: 9,
          alt: null,
          videoUrl: 'https://video.example/field-notes.mp4',
        },
      ],
    }),
    'Bluesky',
  ],
  [
    'instagram',
    InstagramPostLook,
    post('instagram', {
      text: 'Field notes from the weekend.',
      entities: [],
      media: [photo(goldenHourUrl, 1, 1, 'A field at golden hour')],
    }),
    'Instagram',
  ],
];

describe('ResourcePostLooks — visual regression', () => {
  describe.each(LOOKS)('a %s post in its network’s look', (network, Look, lookPost, siteName) => {
    it.each([
      ['desktop', VRT_VIEWPORT_DESKTOP],
      ['mobile', VRT_VIEWPORT_MOBILE],
    ] as const)('renders at %s width', async (name, viewport) => {
      await preloadImages(IMAGES);
      await renderForVRT(
        <div className="p-4 sm:p-6">
          <Look post={lookPost} siteName={siteName} />
        </div>,
        { viewport },
      );
      await expect.element(page.getByTestId('resource-card-post')).toBeVisible();
      await matchVrtFrameScreenshot(`post-look-${network}-${name}`);
    });
  });
});
