import { parsePostReference } from '@/libs/pubchi/capabilities-v1';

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

/** The words by which the service recognises a question about tags, with the greetings it skips. */
const TAG_QUESTION =
  /^(?:(?:hi|hello|hey|yo|ok|okay|thanks|thank you|please|pubchi)[,!.\s]+)*(?:(?:can|could|would) you (?:please )?(?:tell me )?)?(?:suggest|recommend)(?: up to \d+)? tags? for this (post|user)[?!.:]*$/i;

export type TagQuestion = {
  kind: 'post' | 'user';
  /** The post, when the text also has a link to it. */
  postUri?: string;
};

/** A typed question about the tags of "this" post or user. The service answers it only for a selected one. */
export function parseTagQuestion(text: string): TagQuestion | undefined {
  const links: string[] = [];
  const words = text
    .trim()
    .split(/\s+/)
    .filter((word) => {
      const link = parsePostReference(word.replace(/[?!.,]+$/, ''));
      if (link) links.push(link.uri);
      return !link;
    });
  const kind = TAG_QUESTION.exec(words.join(' '))?.[1].toLowerCase();
  if (kind === 'user' && links.length === 0) return { kind };
  if (kind === 'post' && links.length <= 1) return { kind, ...(links[0] ? { postUri: links[0] } : {}) };
  return undefined;
}
