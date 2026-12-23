import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCardPreviewImageUrl } from '@/libs/image/resourceImage';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useCardImage } from './useCardImage';
import { usePostPreviewImage } from './usePostPreviewImage';

/** An X post Pinakes read as text alone, in no group. */
const POST: TPinakesResourceDetail = {
  ...videoFixture,
  uri: 'https://x.com/someone/status/2118000000000000001',
  name: 'A post',
  description: 'A post',
  site: 'x.com',
  type: 'SocialMediaPosting',
  type_path: ['Thing', 'CreativeWork', 'SocialMediaPosting'],
  image: null,
  group: null,
  also_on: [],
};
const STILL = 'https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/still.jpg';

describe('usePostPreviewImage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the preview of a text-only X post in one request with the card’s own image', async () => {
    let answer: (response: Response) => void = () => {};
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => ({
      post: usePostPreviewImage(POST, true),
      card: useCardImage(POST, { canFillIn: true }),
    }));
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`/api/og-metadata?url=${encodeURIComponent(POST.uri)}`);
    expect(result.current.post).toEqual({ image: null, pending: true });

    await act(async () =>
      answer(new Response(JSON.stringify({ url: POST.uri, title: 'A post', image: STILL, type: 'website' }))),
    );
    expect(result.current.post).toEqual({ image: STILL, pending: false });
    expect(result.current.card.shownImageSrc).toBe(getCardPreviewImageUrl(POST.uri, STILL));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
