import { describe, expect, it } from 'vitest';
import {
  cleanTextForLanguageDetection,
  hasTranslatableText,
  splitIntoSentences,
  stripEchoedTargetTag,
  translateStructuredText,
} from './translation.text';

describe('translation.text', () => {
  it('identifies translatable prose and ignores non-translatable posts', () => {
    expect(hasTranslatableText('')).toBe(false);
    expect(hasTranslatableText('   ')).toBe(false);
    expect(hasTranslatableText('https://pubky.app/post/123')).toBe(false);
    expect(hasTranslatableText('#bitcoin #pubky @alice')).toBe(false);
    expect(hasTranslatableText('🔥🔥🔥 12345')).toBe(false);

    expect(hasTranslatableText('Hola mundo desde Pubky')).toBe(true);
    expect(hasTranslatableText('Habari za asubuhi rafiki')).toBe(true);
    expect(hasTranslatableText('こんにちは世界')).toBe(true);
    expect(hasTranslatableText('ሰላም ዓለም')).toBe(true);
  });

  it('extracts prose while stripping URLs, hashtags, mentions, code blocks, and article media', () => {
    const raw = [
      'Check out `const x = 1` and https://example.com #pubky @alice',
      '![cover](attachment:0)',
      '```ts',
      'console.log("ignore me")',
      '```',
      'Real prose stays here.',
    ].join('\n');

    const prose = cleanTextForLanguageDetection(raw);
    expect(prose).toContain('Check out');
    expect(prose).toContain('Real prose stays here.');
    expect(prose).not.toContain('https://example.com');
    expect(prose).not.toContain('#pubky');
    expect(prose).not.toContain('@alice');
    expect(prose).not.toContain('attachment:0');
    expect(prose).not.toContain('console.log');
  });

  it('preserves URLs, hashtags, mentions, inline code, fenced code blocks, and article media during translation', async () => {
    const source = [
      'Mira https://pubky.app con @alice y #bitcoin usando `npm test`.',
      '',
      '![diagram](attachment:2)',
      '',
      '```js',
      'const keep = "untouched";',
      '```',
    ].join('\n');

    const translated = await translateStructuredText(source, async (segments) =>
      segments.map((seg) => seg.replace('Mira', 'Look at').replace('con', 'with').replace('usando', 'using')),
    );

    expect(translated).toContain('Look at https://pubky.app with @alice');
    expect(translated).toContain('#bitcoin');
    expect(translated).toContain('`npm test`');
    expect(translated).toContain('![diagram](attachment:2)');
    expect(translated).toContain('```js\nconst keep = "untouched";\n```');
  });

  it('strips echoed Nano target-language prefixes cleanly', () => {
    expect(stripEchoedTargetTag('##ES Hola mundo')).toBe('Hola mundo');
    expect(stripEchoedTargetTag('##es Hola mundo')).toBe('Hola mundo');
    expect(stripEchoedTargetTag('##sw: Habari yako')).toBe('Habari yako');
    expect(stripEchoedTargetTag('Plain text without tag')).toBe('Plain text without tag');
  });

  it('splits multi-sentence paragraphs into sentences', () => {
    expect(splitIntoSentences('First sentence. Second sentence! Third?')).toEqual([
      'First sentence.',
      'Second sentence!',
      'Third?',
    ]);
  });
});
