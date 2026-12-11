import { validateCapabilities } from '@synonymdev/pubky';
import { describe, expect, it } from 'vitest';
import { getHomeserverCapabilities, HOMESERVER_CAPABILITIES } from '@/config/network';
import { normalizeCapabilities } from './capabilities';

/** The SDK's answer, `null` where it throws. */
function sdkNormalize(input: string): string | null {
  try {
    return validateCapabilities(input);
  } catch {
    return null;
  }
}

const CORPUS = [
  '',
  '/:rw',
  '/:rwe',
  '/:e',
  '/pub/pubky.app/:rw',
  '/pub/pubky.app/:wr',
  '/pub/pubky.app/:ewr',
  '/pub/pubky.app/:rrw',
  '/pub/pubky.app/:r,/pub/pubky.app/:w',
  '/pub/pubky.app/:rw,/pub/pubky.app/posts/:r',
  '/pub/pubky.app/posts/:r,/pub/pubky.app/:rw',
  '/priv/social:r,/priv/social/:r',
  '/priv/:r,/priv/social/:w',
  '/:rw,/pub/x/:r',
  '/pub/x/:r,/:rw',
  '/pub/x/:e,/pub/x/:r',
  '/pub/My File/über:r',
  '/pub/My%20File/%C3%BCber:r',
  '/a..:r',
  '/.hidden:r',
  '/...:r',
  '/pub/file.txt:w',
  `/${'a'.repeat(255)}:r`,
  `/${'a'.repeat(256)}:r`,
  `/${'ü'.repeat(128)}:r`,
  `/${'a/'.repeat(486)}:r`,
  `/${'a/'.repeat(487)}:r`,
  '/priv/social/:x',
  '/priv/social/:',
  '/priv/social/',
  'priv/social/:rw',
  '/priv//social/:rw',
  '/priv/social/../:rw',
  '/priv/social/./:rw',
  '/priv/./social:rw',
  '/priv/social/:rw:r',
  '/priv/so\\cial/:rw',
  '/priv/so\ncial/:rw',
  '/priv/social :rw',
  '/priv/social :rw',
  '/ priv:rw',
  '/pub/x/:rw,',
  ',/pub/x/:rw',
  '/pub/x/:R',
  ':rw',
  '//:rw',
];

describe('normalizeCapabilities', () => {
  it.each(CORPUS)('matches the SDK parser for %j', (input) => {
    expect(normalizeCapabilities(input)).toBe(sdkNormalize(input));
  });

  it('matches the SDK parser for the capabilities the app requests', () => {
    for (const input of [HOMESERVER_CAPABILITIES, getHomeserverCapabilities()]) {
      expect(normalizeCapabilities(input)).toBe(sdkNormalize(input));
    }
  });
});
