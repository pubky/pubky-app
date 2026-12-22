import { describe, expect, it } from 'vitest';
import messages from '../../../messages/en-US.json';
import { PUBCHI_QUESTIONS, pubchiQuestionKey } from './questions';

describe('fixed Pubchi questions', () => {
  it('shows the English user the exact text that is sent', () => {
    expect(messages.PubchiQuestions).toEqual(PUBCHI_QUESTIONS);
  });

  it('recognises only fixed questions', () => {
    expect(pubchiQuestionKey(' Who tagged me? ')).toBe('taggedMe');
    expect(pubchiQuestionKey('Who tagged Alice?')).toBeUndefined();
  });

  // "... on Pubky?" sends the question to the docs instead of the ranking.
  it('asks for the ranking without naming Pubky', () => {
    expect(PUBCHI_QUESTIONS.mostFollowed).toBe('Who are the most followed users?');
  });
});
