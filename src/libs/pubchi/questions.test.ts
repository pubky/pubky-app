import { buildUri } from 'pubky-social-specs';
import { describe, expect, it } from 'vitest';
import messages from '../../../messages/en-US.json';
import { parseTagQuestion, PUBCHI_QUESTIONS, pubchiQuestionKey } from './questions';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const POST_URI = buildUri(OWNER, 'post', '0035Q0HAH8V00');
const POST_LINK = `https://pubky.app/post/${OWNER}/0035Q0HAH8V00`;

describe('fixed Pubchi questions', () => {
  it('shows the English user the exact text that is sent', () => {
    expect(messages.PubchiQuestions).toEqual(PUBCHI_QUESTIONS);
  });

  it('recognises only fixed questions', () => {
    expect(pubchiQuestionKey(' Who tagged me? ')).toBe('taggedMe');
    expect(pubchiQuestionKey('Who tagged Alice?')).toBeUndefined();
  });

  it.each([
    [PUBCHI_QUESTIONS.suggestPostTags, 'post'],
    ['suggest tags for this post?', 'post'],
    ['Hey Pubchi, can you please suggest up to 3 tags for this post!', 'post'],
    [PUBCHI_QUESTIONS.suggestUserTags, 'user'],
    [' Recommend a tag for this user. ', undefined],
    [' Recommend tag for this user. ', 'user'],
    ['Suggest tags for this post about bitcoin', undefined],
    ['Suggest tags for this thread', undefined],
    [PUBCHI_QUESTIONS.trendingTags, undefined],
    ['', undefined],
  ])('reads "%s" as a tag question about a %s', (text, kind) => {
    expect(parseTagQuestion(text)).toEqual(kind && { kind });
  });

  it.each([
    [`Suggest tags for this post ${POST_LINK}`, { kind: 'post', postUri: POST_URI }],
    [`Suggest tags for this post: ${POST_URI}?`, { kind: 'post', postUri: POST_URI }],
    [`${POST_LINK}\nSuggest tags for this post`, { kind: 'post', postUri: POST_URI }],
    [`Suggest tags for this user ${POST_LINK}`, undefined],
    [`Suggest tags for this post ${POST_LINK} ${POST_LINK}`, undefined],
    [POST_LINK, undefined],
  ])('takes the post from a link in "%s"', (text, expected) => {
    expect(parseTagQuestion(text)).toEqual(expected);
  });

  // "... on Pubky?" sends the question to the docs instead of the ranking.
  it('asks for the ranking without naming Pubky', () => {
    expect(PUBCHI_QUESTIONS.mostFollowed).toBe('Who are the most followed users?');
  });
});
