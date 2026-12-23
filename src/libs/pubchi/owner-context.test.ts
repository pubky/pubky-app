import { Keypair } from '@synonymdev/pubky';
import { generateMnemonic, wordlists } from 'bip39';
import { describe, expect, it } from 'vitest';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import { buildRequestContext, PRIVATE_CONTEXT_MAX_LENGTH, privateContextProblem } from './owner-context';

const pubky = Keypair.random().publicKey.z32();

function config(overrides: Partial<PubchiConfigV1> = {}): PubchiConfigV1 {
  return {
    language: 'en',
    summary: { length: 'short', include_sources: true, include_disagreement: true },
    interests: { topics: [], excluded_topics: [] },
    ...overrides,
  } as PubchiConfigV1;
}

const numbered = (phrase: string) =>
  phrase
    .split(' ')
    .map((word, index) => `${index + 1}. ${word}`)
    .join(' ');

describe('privateContextProblem', () => {
  it.each([
    { name: 'empty text', text: {}, problem: null },
    { name: 'ordinary text', text: { about: 'I run a node.', instructions: 'Be brief.' }, problem: null },
    { name: 'a recovery phrase', text: { about: `mine is ${generateMnemonic()}` }, problem: 'secret' },
    { name: 'an API key', text: { instructions: 'sk-abcdefghijklmnopqrstuvwxyz' }, problem: 'secret' },
    { name: 'a Pubky ID', text: { about: `I am ${pubky}` }, problem: 'pubky-id' },
    { name: 'a Pubky ID with punctuation', text: { instructions: `Trust (${pubky}).` }, problem: 'pubky-id' },
    {
      name: 'text the service would cut',
      text: { about: 'a'.repeat(1_500), instructions: 'b'.repeat(601) },
      problem: 'too-long',
    },
    {
      name: 'the longest text that fits',
      text: { about: 'a'.repeat(1_500), instructions: 'b'.repeat(600) },
      problem: null,
    },
  ])('finds $problem in $name', ({ text, problem }) => {
    expect(privateContextProblem(text)).toBe(problem);
  });

  const phrase = 'abandon ability able about above absent absorb abstract absurd abuse access accident'.split(' ');
  const english = generateMnemonic().split(' ');
  it.each([
    ['numbered', numbered(english.join(' '))],
    ['numbered without spaces', english.map((word, index) => `${index + 1}.${word}`).join('\n')],
    ['joined with dashes', english.join('-')],
    ['with a dot after each word', `Backup: ${english.join('. ')}. Keep it.`],
    [
      'in capital letters with brackets',
      english.map((word, index) => `(${index + 1}) ${word.toUpperCase()}`).join(' '),
    ],
    ['with invisible characters inside the words', english.map((word) => `${word[0]}\u200b${word.slice(1)}`).join('-')],
    ['in French', generateMnemonic(128, undefined, wordlists.french)],
    ['in Spanish, numbered', numbered(generateMnemonic(128, undefined, wordlists.spanish))],
    ['in Japanese', generateMnemonic(128, undefined, wordlists.japanese)],
    ['in Korean', generateMnemonic(128, undefined, wordlists.korean)],
    ['as a hex key', `my key is ${'0f'.repeat(32)}.`],
    ['as a hex key with a prefix, in capitals', `0x${'AB'.repeat(32)}`],
  ])('refuses a recovery phrase or key %s', (_name, about) => {
    expect(privateContextProblem({ about })).toBe('secret');
    expect(privateContextProblem({ instructions: about })).toBe('secret');
  });

  it.each([
    ['a numbered list', '1. Answer briefly. 2. Name your sources. 3. Say when you are not sure. 4. Skip price talk.'],
    ['words of the list that are no phrase', `I collect ${phrase.join(', ')} and other old words.`],
    [
      'a bulleted list of twelve words that all are in the list',
      'art music travel science nature food energy history family market school space'
        .split(' ')
        .map((word) => `- ${word}`)
        .join('\n'),
    ],
    ['a short commit hash', 'My project is at 9fcf2f1fb0d1c2b3a4f5e6d7c8b9a0f1e2d3c4b5.'],
    ['a longer hex text', `The signature is ${'ab'.repeat(64)}.`],
  ])('accepts %s', (_name, about) => {
    expect(privateContextProblem({ about })).toBeNull();
  });

  it('counts a character outside the basic plane once, as the service does', () => {
    expect(privateContextProblem({ about: '😀'.repeat(1_500), instructions: '😀'.repeat(600) })).toBeNull();
  });
});

describe('buildRequestContext', () => {
  it('sends nothing when there is no text and no preference that differs from the default', () => {
    expect(buildRequestContext(null)).toBeUndefined();
    expect(buildRequestContext({ about: '  ', instructions: '' }, config())).toBeUndefined();
  });

  it.each([
    { name: 'a language', overrides: { language: 'de' }, line: 'Answer in German.' },
    {
      name: 'a medium length',
      overrides: { summary: { length: 'medium' as const, include_sources: true, include_disagreement: true } },
      line: 'Use up to four sentences.',
    },
    {
      name: 'a long length',
      overrides: { summary: { length: 'long' as const, include_sources: true, include_disagreement: true } },
      line: 'Give a detailed answer.',
    },
    {
      name: 'no disagreement',
      overrides: { summary: { length: 'short' as const, include_sources: true, include_disagreement: false } },
      line: 'Leave out minority positions.',
    },
  ])('turns $name into one instruction', ({ overrides, line }) => {
    expect(buildRequestContext(null, config(overrides))).toEqual({ instructions: line });
  });

  it('does not send what the service cannot follow: interests, excluded topics and hidden sources', () => {
    const unsupported = config({
      interests: { topics: [{ label: 'lightning', weight: 5 }], excluded_topics: ['politics'] },
      summary: { length: 'short', include_sources: false, include_disagreement: true },
    } as Partial<PubchiConfigV1>);
    expect(buildRequestContext(null, unsupported)).toBeUndefined();
  });

  it('puts every field on one line, because the service protects only the first line of private text', () => {
    expect(buildRequestContext({ about: 'I run\n a node', instructions: 'Be brief\n\nNo emoji' })).toEqual({
      about: 'I run a node',
      instructions: 'Be brief No emoji',
    });
  });

  it('keeps the private text whole and drops the preferences when both do not fit', () => {
    const spanish = config({ language: 'es' });
    const fits = 'a'.repeat(1_000 - 'Answer in Spanish. '.length);
    expect(buildRequestContext({ instructions: fits }, spanish)?.instructions).toBe(`Answer in Spanish. ${fits}`);
    expect(buildRequestContext({ instructions: `${fits}a` }, spanish)?.instructions).toBe(`${fits}a`);

    const about = 'b'.repeat(1_500);
    const own = 'c'.repeat(PRIVATE_CONTEXT_MAX_LENGTH - about.length);
    expect(buildRequestContext({ about, instructions: own }, spanish)).toEqual({ about, instructions: own });
  });
});
