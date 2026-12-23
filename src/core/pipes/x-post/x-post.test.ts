import type { Tweet } from 'react-tweet/api';
import { describe, expect, it } from 'vitest';
import { asOpaque } from '@/test-utils/type-assertions';
import { findXPostVideo, getXPostId, getXPostVideo, toXPost } from './x-post';

const tweet = (overrides: Partial<Tweet> = {}): Tweet =>
  asOpaque<Tweet>({
    id_str: '20',
    text: 'just setting up my twttr &amp; more https://t.co/abc https://t.co/media',
    display_text_range: [0, 52],
    created_at: '2006-03-21T20:50:14.000Z',
    user: { name: 'jack', screen_name: 'jack' },
    entities: {
      urls: [
        {
          url: 'https://t.co/abc',
          expanded_url: 'https://example.com/page',
          display_url: 'example.com/page',
          indices: [36, 52],
        },
      ],
    },
    ...overrides,
  });

describe('getXPostId', () => {
  it.each([
    ['https://x.com/jack/status/20', '20'],
    ['https://twitter.com/jack/status/20?s=1', '20'],
    ['https://mobile.x.com/jack/status/20/photo/1', '20'],
    ['http://www.twitter.com/jack/status/20', '20'],
    ['https://x.com/jack/status/9223372036854775807', '9223372036854775807'],
  ])('reads %s', (link, id) => expect(getXPostId(link)).toBe(id));

  it.each([
    'https://x.com/jack',
    'https://x.com/jack/status/abc',
    'https://evil.example/jack/status/20',
    'https://x.com.evil.example/jack/status/20',
    'ftp://x.com/jack/status/20',
    `https://x.com/jack/status/${'1'.repeat(21)}`,
    'https://x.com/jack/status/9223372036854775808',
    'https://x.com/jack/status/020',
    'not a link',
    null,
  ])('reads no ID from %s', (link) => expect(getXPostId(link)).toBeNull());
});

describe('toXPost', () => {
  it('keeps only what the app’s player needs: no video for a post without one', () => {
    expect(toXPost(tweet())).toEqual({ id: '20', videos: [] });
  });

  it('gives a video with no MP4 file (a live broadcast) no file to play', () => {
    const post = toXPost(
      tweet({
        video: asOpaque({ poster: 'https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/still.jpg', variants: [] }),
      }),
    );
    const still = 'https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/still.jpg';
    expect(post).toEqual({ id: '20', videos: [{ url: null, aspect: null, still }] });
  });

  it('picks the video’s MP4 on X’s video host, the highest bit rate up to 720p, never a playlist or another host', () => {
    const variants = [
      { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/a.m3u8' },
      { content_type: 'video/mp4', bitrate: 256000, url: 'https://video.twimg.com/vid/320x180/a.mp4' },
      { content_type: 'video/mp4', bitrate: 2176000, url: 'https://video.twimg.com/vid/1280x720/a.mp4' },
      { content_type: 'video/mp4', bitrate: 10368000, url: 'https://video.twimg.com/vid/1920x1080/a.mp4' },
      { content_type: 'video/mp4', bitrate: 2000000, url: 'https://evil.example/a.mp4' },
    ];
    const post = toXPost(
      tweet({
        mediaDetails: asOpaque([
          {
            type: 'video',
            media_url_https: 'https://pbs.twimg.com/amplify_video_thumb/1/img/still.jpg',
            video_info: { variants, aspect_ratio: [16, 9] },
          },
        ]),
      }),
    );
    expect(post?.videos).toHaveLength(1);
    expect(post?.videos[0].url).toBe('https://video.twimg.com/vid/1280x720/a.mp4');
    expect(post?.videos[0].aspect).toBeCloseTo(16 / 9);
    expect(post).not.toHaveProperty('text');
    expect(post).not.toHaveProperty('images');
  });

  it('refuses an answer that is no post', () => {
    expect(toXPost(null)).toBeNull();
    expect(toXPost(tweet({ id_str: 'x' }))).toBeNull();
  });
});

describe('findXPostVideo', () => {
  const video = (name: string, aspect: number) => ({
    url: `https://video.twimg.com/${name}.mp4`,
    aspect,
    still: `https://pbs.twimg.com/${name}.jpg`,
  });
  const [a, b] = [video('a', 1), video('b', 2)];

  it('gives the shape of the card’s own file: the video it is, or the post’s only one', () => {
    expect(findXPostVideo({ id: '20', videos: [a, b] }, { src: `${b.url}?tag=12` })).toBe(b);
    expect(findXPostVideo({ id: '20', videos: [a, b] }, { src: 'https://video.twimg.com/other.mp4' })).toBeNull();
    expect(findXPostVideo({ id: '20', videos: [a] }, { src: 'https://video.twimg.com/other.mp4' })).toBe(a);
  });

  it('gives no video for a press that names none of several', () => {
    expect(findXPostVideo({ id: '20', videos: [a, b] }, {})).toBeNull();
    expect(findXPostVideo({ id: '20', videos: [a] }, {})).toBe(a);
    expect(findXPostVideo(null, {})).toBeNull();
  });
});

describe('getXPostVideo', () => {
  it('takes a card’s MP4 stream on X’s video host only', () => {
    const url = 'https://video.twimg.com/vid/1280x720/a.mp4';
    expect(getXPostVideo({ stream: { url, type: 'video/mp4', preview: false } })).toBe(url);
    expect(
      getXPostVideo({ stream: { url: 'https://evil.example/a.mp4', type: 'video/mp4', preview: false } }),
    ).toBeNull();
    expect(getXPostVideo(null)).toBeNull();
  });
});
