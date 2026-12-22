import { Keypair } from '@synonymdev/pubky';
import { generateMnemonic } from 'bip39';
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
