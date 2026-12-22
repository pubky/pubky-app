import { CircleHelp, type LucideIcon, Search, Sparkles, Users } from 'lucide-react';
import type { PubchiQuestionKey } from '@/libs/pubchi/questions';
import type { Phase0Purpose } from '@/libs/pubchi/schemas/request';

/** `key` names both the label in `PubchiQuickQuestions` and the text that is sent, in `PUBCHI_QUESTIONS`. */
type QuickQuestion = { key: PubchiQuestionKey; purpose: Phase0Purpose; icon: LucideIcon; testId?: string };

export const PUBCHI_DAILY_QUESTION: QuickQuestion = {
  key: 'missed',
  purpose: 'ask',
  icon: CircleHelp,
  testId: 'pubchi-daily-question',
};

export const PUBCHI_QUICK_QUESTIONS: readonly QuickQuestion[] = [
  { key: 'taggedMe', purpose: 'who-tagged-me', icon: Users, testId: 'pubchi-who-tagged-me' },
  { key: 'mostFollowed', purpose: 'ask', icon: Search },
  { key: 'mostTagged', purpose: 'ask', icon: Search },
  { key: 'topTaggers', purpose: 'ask', icon: Users },
  { key: 'activeThreads', purpose: 'ask', icon: Sparkles },
  { key: 'trendingTags', purpose: 'ask', icon: Search },
  { key: 'whoToFollow', purpose: 'ask', icon: Users },
  { key: 'quietFollows', purpose: 'ask', icon: CircleHelp },
];
