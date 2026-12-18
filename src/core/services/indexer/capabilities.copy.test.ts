import type { MissingReason } from '@synonymdev/pubky-indexer';
import { CAPABILITY_IDS } from '@synonymdev/pubky-indexer/social';
import { describe, expect, it } from 'vitest';
import {
  CAPABILITY_CLASS_COPY,
  CAPABILITY_COPY,
  CAPABILITY_TAG,
  ownDataLine,
  suggestionsEmptyLine,
  WHAT_WORKS,
} from './capabilities.copy';

const OWN_REASONS: MissingReason[] = [
  'noPacket',
  'lookupFailed',
  'lookupRefused',
  'homeserverFailing',
  'notOnHomeserver',
];

/** Words that name the machinery rather than what a person sees. */
const BANNED = /\b(indexer|index|nexus|global|hops?|crawl\w*|scope|sync\w*)\b/i;
/** En and em dashes, and the other long dashes. */
const DASHES = new RegExp('[\\u2012-\\u2015]');

const everyText = (): string[] => [
  ...Object.values(CAPABILITY_COPY).flatMap(({ name, line, action }) => [
    ...(name === null ? [] : [name]),
    line,
    ...(action === undefined ? [] : [action.label]),
  ]),
  ...Object.values(CAPABILITY_CLASS_COPY).flatMap(({ title, line }) => (line === null ? [title] : [title, line])),
  CAPABILITY_TAG,
  WHAT_WORKS.link,
  WHAT_WORKS.description,
  ...[0, 2].flatMap((following) => [true, false].map((firstRead) => suggestionsEmptyLine({ following, firstRead }))),
  ...OWN_REASONS.map(ownDataLine),
  ...OWN_REASONS.map((ownMissing) => suggestionsEmptyLine({ following: 0, firstRead: false, ownMissing })),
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

  it('lists each feature under one name, so no feature reads as in two classes', () => {
    const names = Object.values(CAPABILITY_COPY).flatMap(({ name }) => (name === null ? [] : [name]));
    const outside = names.filter((name) => /outside your network/.test(name));
    expect(new Set(outside).size).toBe(outside.length);
  });

  it('says why Who to follow is empty in the words of the state', () => {
    expect(suggestionsEmptyLine({ following: 0, firstRead: false })).toBe('Follow someone to see who they follow.');
    // During a first read even the follows are still arriving
    expect(suggestionsEmptyLine({ following: 0, firstRead: true })).toMatch(/arrives/);
    expect(suggestionsEmptyLine({ following: 2, firstRead: true })).toMatch(/arrives/);
    expect(suggestionsEmptyLine({ following: 2, firstRead: false })).toMatch(/^No suggestions yet/);
  });

  it('never asks to follow someone when the account’s own follows could not be read', () => {
    for (const ownMissing of OWN_REASONS) {
      const line = suggestionsEmptyLine({ following: 0, firstRead: false, ownMissing });
      expect(line).not.toMatch(/Follow someone/);
      expect(line.startsWith(ownDataLine(ownMissing))).toBe(true);
    }
  });

  it('says P2P where a feature is missing, as the sync details do', () => {
    expect(CAPABILITY_COPY.unserved.line).toBe('This view is not available in P2P.');
    expect(Object.values(CAPABILITY_COPY).filter(({ line }) => /this version/.test(line))).toEqual([]);
  });

  it('ends every note line as a sentence', () => {
    expect(Object.values(CAPABILITY_COPY).filter(({ line }) => !line.endsWith('.'))).toEqual([]);
  });
});
