import { describe, expect, it } from 'vitest';
import { englishTranslations } from '@/test-utils/english-messages';
import { pubchiSourceKeys } from './source-labels';

describe('pubchiSourceKeys', () => {
  it('names each source once, in plain words', () => {
    const label = englishTranslations('PubchiAnswerSources');
    const keys = pubchiSourceKeys(['rank_tags_apply', 'nexus_user_tags', 'top_posts', 'knowledge', 'web', 'brain']);
    expect(keys.map((key) => label(key))).toEqual(['tags', 'posts', 'Pubky docs', 'web search', 'the model']);
  });

  it.each(['new_tool', 'constructor', 'toString'])('gives %s a neutral name', (tool) => {
    expect(pubchiSourceKeys([tool])).toEqual(['network']);
  });
});
