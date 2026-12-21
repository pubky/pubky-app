import type { Tweet } from 'react-tweet/api';

export const TWEET = {
  __typename: 'Tweet',
  id_str: '20',
  lang: 'en',
  text: 'Sample post',
  display_text_range: [0, 11],
  created_at: '2026-12-20T00:00:00.000Z',
  user: {
    id_str: '10',
    name: 'Alice Example',
    screen_name: 'alice_example',
    profile_image_url_https: 'https://example.org/avatar.jpg',
    profile_image_shape: 'Circle',
    verified: false,
    is_blue_verified: false,
  },
  edit_control: {
    edit_tweet_ids: ['20'],
    editable_until_msecs: '0',
    is_edit_eligible: false,
    edits_remaining: '0',
  },
  isEdited: false,
  isStaleEdit: false,
  favorite_count: 0,
  conversation_count: 0,
  news_action_type: 'conversation',
} satisfies Tweet;
