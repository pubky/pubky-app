/** Keys of the `PubchiAnswerSources` messages that name a source in plain words. */
export type PubchiSourceKey =
  'people' | 'posts' | 'tags' | 'follows' | 'activity' | 'docs' | 'web' | 'model' | 'network';

/** Tool names from the service, in the short form it puts in `tool_trace_summary`. */
const SOURCE_BY_TOOL: Record<string, PubchiSourceKey> = {
  rank_users: 'people',
  nexus_influencer: 'people',
  search_users: 'people',
  profile_card: 'people',
  identity_summary: 'people',
  get_relationship: 'follows',
  recommend: 'follows',
  recommend_follows: 'follows',
  stale_follows: 'follows',
  follow_path: 'follows',
  trust_view: 'follows',
  rank_tags_recv: 'tags',
  rank_tags_apply: 'tags',
  nexus_user_tags: 'tags',
  tag_landscape: 'tags',
  get_tag_landscape: 'tags',
  emerging_topics: 'tags',
  top_posts: 'posts',
  scout_get_thread: 'posts',
  get_post: 'posts',
  related_posts: 'posts',
  mentions_of: 'posts',
  what_changed: 'activity',
  what_did_i_miss: 'activity',
  notifications: 'activity',
  knowledge: 'docs',
  web: 'web',
  brain: 'model',
  answer: 'model',
};

/** Name each source once. A tool this App version does not know still counts as public Pubky data. */
export function pubchiSourceKeys(tools: readonly string[]): PubchiSourceKey[] {
  return [...new Set(tools.map((tool) => (Object.hasOwn(SOURCE_BY_TOOL, tool) ? SOURCE_BY_TOOL[tool] : 'network')))];
}
