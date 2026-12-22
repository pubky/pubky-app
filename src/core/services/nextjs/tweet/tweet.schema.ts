import type { Tweet } from 'react-tweet/api';
import { z } from 'zod';

const indices = z.tuple([z.number(), z.number()]);
const tag = z.object({ indices, text: z.string() });
const link = z.object({ indices, display_url: z.string(), expanded_url: z.string() });
const entities = z.object({
  hashtags: z.array(tag).optional(),
  symbols: z.array(tag).optional(),
  user_mentions: z.array(z.object({ indices, screen_name: z.string() })).optional(),
  urls: z.array(link).optional(),
  media: z.array(link).optional(),
});

const media = z.object({
  media_url_https: z.url(),
  original_info: z.object({ width: z.number().positive(), height: z.number().positive() }),
});
const video = media.extend({
  type: z.enum(['video', 'animated_gif']),
  video_info: z.object({
    // react-tweet selects an MP4 source even when the player is paused.
    variants: z
      .array(z.object({ content_type: z.string(), url: z.string() }))
      .refine((variants) => variants.some((variant) => variant.content_type === 'video/mp4')),
  }),
});

const post = z.object({
  id_str: z.string().min(1),
  text: z.string(),
  display_text_range: indices,
  user: z.object({ name: z.string(), screen_name: z.string().min(1) }),
  entities: entities.optional(),
  mediaDetails: z.array(z.union([media.extend({ type: z.literal('photo') }), video])).optional(),
});

const tweet = post.extend({
  __typename: z.literal('Tweet'),
  created_at: z.string().refine((date) => Number.isFinite(Date.parse(date))),
  favorite_count: z.number(),
  conversation_count: z.number(),
  in_reply_to_screen_name: z.string().nullish(),
  in_reply_to_status_id_str: z.string().nullish(),
  quoted_tweet: post.optional(),
});

/** Check what react-tweet reads, retaining the original payload and all optional fields. */
export function isRenderableTweet(value: unknown): value is Tweet {
  return tweet.safeParse(value).success;
}
