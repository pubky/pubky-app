import { describe, expect, it } from 'vitest';
import { CAPABILITY_IDS } from '@/libs/indexer/social';
import { CAPABILITY_CLASS_COPY, CAPABILITY_COPY, CAPABILITY_TAG, WHAT_WORKS } from './capabilities.copy';

/** Words that name the machinery rather than what a person sees. */
const BANNED = /\b(indexer|index|nexus|global|hops?|crawl\w*|scope|sync\w*)\b/i;
/** En and em dashes, and the other long dashes. */
const DASHES = new RegExp('[\\u2012-\\u2015]');

const everyText = (): string[] => [
  ...Object.values(CAPABILITY_COPY).flatMap(({ name, line }) => (name === null ? [line] : [name, line])),
  ...Object.values(CAPABILITY_CLASS_COPY).flatMap(({ title, line }) => (line === null ? [title] : [title, line])),
  CAPABILITY_TAG,
  WHAT_WORKS.title,
  WHAT_WORKS.navLabel,
  WHAT_WORKS.link,
  WHAT_WORKS.description,
  WHAT_WORKS.visitor,
];

describe('capability copy', () => {
  it('has words for every feature of the table, and for no other', () => {
    expect(Object.keys(CAPABILITY_COPY).sort()).toEqual([...CAPABILITY_IDS].sort());
  });

  it('never names the machinery behind a feature', () => {
    expect(everyText().filter((text) => BANNED.test(text))).toEqual([]);
  });

  it('uses no dash characters', () => {
    expect(everyText().filter((text) => DASHES.test(text))).toEqual([]);
  });

  it('ends every note line as a sentence', () => {
    expect(Object.values(CAPABILITY_COPY).filter(({ line }) => !line.endsWith('.'))).toEqual([]);
  });
});
