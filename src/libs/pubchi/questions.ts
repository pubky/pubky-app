/**
 * Questions the App sends as fixed text. The service and `PubchiApplication.query` compare them letter by letter,
 * so they stay English. Show them through the `PubchiQuestions` messages, which use the same keys.
 */
export const PUBCHI_QUESTIONS = {
  missed: 'What did I miss?',
  taggedMe: 'Who tagged me?',
  mostFollowed: 'Who are the most followed users?',
  mostTagged: 'Who has the most tags?',
  topTaggers: 'Who are the top taggers?',
  activeThreads: 'What are the most active threads right now?',
  trendingTags: 'What tags are trending this week?',
  whoToFollow: 'Who should I follow?',
  quietFollows: 'Which accounts I follow have gone quiet?',
  summarizeThread: 'Summarize this thread',
  suggestPostTags: 'Suggest tags for this post',
  suggestUserTags: 'Suggest tags for this user',
} as const;

export type PubchiQuestionKey = keyof typeof PUBCHI_QUESTIONS;

const KEY_BY_TEXT = new Map(
  Object.entries(PUBCHI_QUESTIONS).map(([key, text]): [string, PubchiQuestionKey] => [text, key as PubchiQuestionKey]),
);

/** The message key of a fixed question, or undefined for text the user wrote. */
export function pubchiQuestionKey(text: string): PubchiQuestionKey | undefined {
  return KEY_BY_TEXT.get(text.trim());
}
