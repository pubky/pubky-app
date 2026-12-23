import { describe, expect, it } from 'vitest';
import { englishTranslations } from '@/test-utils/english-messages';
import { pubchiBasisKey } from './basis-copy';
import { PUBCHI_ANSWER_BASIS } from './schemas/answer';

describe('pubchiBasisKey', () => {
  const heading = englishTranslations('PubchiBasis');

  it.each(PUBCHI_ANSWER_BASIS)('has a heading for %s', (basis) => {
    expect(pubchiBasisKey(basis)).toBe(basis);
    expect(heading(pubchiBasisKey(basis))).toMatch(/^From /);
  });

  it.each([undefined, 'corpus-v2'])('does not name a source for %s', (basis) => {
    expect(heading(pubchiBasisKey(basis))).toBe("Pubchi's answer");
  });
});
