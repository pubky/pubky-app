import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { XPostVideoApplication } from '@/application/x-post-video/x-post-video';
import { TWEET } from '@/test-utils/tweet';
import { getResourcePost, ResourcePost, type TResourcePost } from './ResourcePost';

// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);

const POST_URL = 'https://x.com/someone/status/1';
const still = (name: string) => `https://pbs.twimg.com/ext_tw_video_thumb/${name}/pu/img/${name}.jpg`;
const file = (name: string) => `https://video.twimg.com/ext_tw_video/${name}/vid/${name}.mp4`;

/** A clip as X's answer has it. */
const clip = (name: string, aspect: [number, number], bitrate: number, thumb = still(name)) => ({
  type: 'video',
  media_url_https: thumb,
  original_info: { width: aspect[0] * 80, height: aspect[1] * 80 },
  video_info: { aspect_ratio: aspect, variants: [{ content_type: 'video/mp4', bitrate, url: file(name) }] },
});
/** The two clips of the report: the second has the higher bit rate. */
const LANDSCAPE = clip('landscape', [16, 9], 832_000);
const PORTRAIT = clip('portrait', [9, 16], 2_176_000);

const ELSEWHERE = {
  aspect_ratio: [16, 9],
  variants: [{ content_type: 'video/mp4', url: 'https://evil.example/a.mp4' }],
};

const answer = (mediaDetails: unknown[]) => ({ data: { ...TWEET, id_str: '1', mediaDetails } });

/** The post's card as Pinakes answers it, each video by its still alone. */
const card = (stills: (string | null)[]) =>
  getResourcePost({
    uri: POST_URL,
    status: 'ok',
    type: 'SocialMediaPosting',
    type_path: ['Thing', 'CreativeWork', 'Article', 'SocialMediaPosting'],
    name: 'two clips',
    description: 'two clips',
    embed: null,
    post: {
      network: 'x',
      text: 'two clips',
      media: stills.map((url) => ({ kind: 'video', url: url ?? 'https://pbs.twimg.com/media/unknown.jpg' })),
    },
  }) as TResourcePost;

const play = async (index: number) => {
  await act(async () => fireEvent.click(screen.getAllByRole('button', { name: /Play the video of the post/ })[index]));
};
const shown = () => {
  const player = screen.queryByTestId('x-post-video');
  return player && { src: player.dataset.src, aspect: Number(player.style.aspectRatio.split('/')[0]) };
};

describe('an X post with several videos and no file of Pinakes’', () => {
  const fetchMock = vi.fn();
  const serve = (body: unknown) =>
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }),
    );
  const open = (stills: (string | null)[]) =>
    render(<ResourcePost post={card(stills)} href="/r" renderPostEmbed={() => <p>X’s own post</p>} />);

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    XPostVideoApplication.clearReads();
  });

  it.each([
    ['the first', 0, 'landscape', 16 / 9],
    ['the second', 1, 'portrait', 9 / 16],
  ])('plays the clip of %s still in its own shape', async (_name, index, name, aspect) => {
    serve(answer([LANDSCAPE, PORTRAIT]));
    open([still('landscape'), still('portrait')]);
    await play(index);
    expect(shown()?.src).toBe(file(name));
    expect(shown()?.aspect).toBeCloseTo(aspect);
  });

  it('finds the clip by its still in another size and format', async () => {
    serve(answer([LANDSCAPE, PORTRAIT]));
    open([still('landscape').replace('.jpg', '?format=jpg&name=small'), still('portrait')]);
    await play(0);
    expect(shown()?.src).toBe(file('landscape'));
  });

  it.each([
    ['no clip has its still', [LANDSCAPE, PORTRAIT]],
    [
      'two clips have its still',
      [clip('a', [16, 9], 1, still('landscape')), clip('b', [9, 16], 2, still('landscape'))],
    ],
    ['the clip has no file on X’s video host', [{ ...LANDSCAPE, video_info: ELSEWHERE }, PORTRAIT]],
    ['X answers with one clip, another one', [PORTRAIT]],
  ])('shows X’s own post, never another clip, when %s', async (name, clips) => {
    serve(answer(clips));
    open([name.startsWith('no clip') ? null : still('landscape'), still('portrait')]);
    await play(0);
    expect(shown()).toBeNull();
    expect(screen.getByText('X’s own post')).toBeInTheDocument();
  });

  it('plays a post’s only video whatever its still', async () => {
    serve(answer([LANDSCAPE]));
    open([null]);
    await play(0);
    expect(shown()?.src).toBe(file('landscape'));
  });
});
