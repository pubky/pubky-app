import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import * as pubchiFlags from '@/libs/pubchi/flags';
import english from '../../messages/en-US.json';
import { clientMessages } from './clientMessages';

afterEach(() => vi.restoreAllMocks());

it('ships the controls for legal pages while keeping their documents server-side', () => {
  const client = clientMessages(english);
  expect(client).not.toHaveProperty('PrivacyPolicy');
  expect(client).not.toHaveProperty('TermsOfService');
  expect(client).not.toHaveProperty('Offline');
  expect(client.Language).toEqual(english.Language);
});

it('sends the Pubchi texts only when Pubchi is on', () => {
  const enabled = vi.spyOn(pubchiFlags, 'isPubchiEnabled').mockReturnValue(true);
  expect(clientMessages(english)).toHaveProperty('PubchiPanel', english.PubchiPanel);
  expect(clientMessages(english)).toHaveProperty('usePubchiQuery', english.usePubchiQuery);

  enabled.mockReturnValue(false);
  expect(clientMessages(english)).not.toHaveProperty('PubchiPanel');
  expect(clientMessages(english)).not.toHaveProperty('usePubchiQuery');
});

it('keeps every text that code outside Pubchi can show while Pubchi is off', () => {
  vi.spyOn(pubchiFlags, 'isPubchiEnabled').mockReturnValue(false);
  const sent = clientMessages(english);
  const left = Object.keys(english).filter((namespace) => namespace.includes('Pubchi') && !(namespace in sent));
  const names = new RegExp(`['"](?:${left.join('|')})[.'"]`);
  // The Pubchi pages redirect while the flag is off, and the header mounts its panel only when it is on. The dialog
  // that deletes an account asks for the data notice either way.
  const behindFlag = /[\\/](?:Pubchi|usePubchi(?!DataNotice)\w+)[\\/]|HeaderPubchiPanel\.tsx$/;

  const src = join(process.cwd(), 'src');
  const readers = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) => names.test(readFileSync(join(src, file), 'utf8')));

  expect(readers.length).toBeGreaterThan(0);
  expect(readers.filter((file) => !behindFlag.test(file))).toEqual([]);
});
