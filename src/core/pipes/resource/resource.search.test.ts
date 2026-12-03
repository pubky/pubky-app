import { describe, expect, it } from 'vitest';
import { hasCredentialLink, isResolvableLink } from './resource.search';

describe('isResolvableLink', () => {
  it.each([
    ['https://open.spotify.com/track/1', true],
    ['https://user@open.spotify.com/track/1', false],
    ['https://user:secret@open.spotify.com/track/1', false],
    ['https://:secret@open.spotify.com/track/1', false],
    ['https://x.com/@user', true],
    ['https://mastodon.social/@name', true],
    ['not a link', false],
    ['https://example.invalid/?u=https://alice:secret@other.invalid/', false],
    ['https://ali\tce:secret@example.invalid/a', false],
    ['https://example.invalid/?u=https://other.invalid/a', true],
    ['https://twitter.com/intent/tweet?url=https://example.invalid&text=hi%20@bob', true],
  ])('%s may be sent: %s', (uri, expected) => {
    expect(isResolvableLink(uri)).toBe(expected);
  });
});

describe('hasCredentialLink', () => {
  it.each([
    ['listen https://user:secret@open.spotify.com/track/1', true],
    ['https://user@open.spotify.com/track/1 jazz', true],
    ['<https://user@host>', true],
    ['daft punk', false],
    ['https://open.spotify.com/track/1?via=a@b', false],
    ['mail alice@example.com', false],
    ['https://x.com/@user', false],
    ['follow https://mastodon.social/@name', false],
    ['doi:https://user:secret@example.com', true],
    ['https://example.com/?u=https://user:secret@bank.com', true],
    ['doi:10.1234/https://a.org/https://user:secret@host', true],
    ['https:user:secret@host', true],
    ['https:/user:secret@host', true],
    ['https:\\\\user:secret@host', true],
    ['https://example.com/?u=https://bank.com/@me', false],
    // A browser drops tabs and line breaks inside a link, which brings its username back together
    ['https://ali\tce:secret@example.invalid/a', true],
    ['https://alice:sec\nret@example.invalid/a', true],
    ['https://alice:secret\r@example.invalid/a', true],
    // In a link held by another, `&` ends it (the outer link's next parameter)
    ['https://twitter.com/intent/tweet?url=https://example.invalid&text=hi%20@bob', false],
    ['https://a&b:secret@example.invalid', true],
    // Only there: in a path or fragment `&` splits nothing
    ['https://outer.invalid/https://a&b:secret@example.invalid', true],
    ['https://outer.invalid/#https://a&b:secret@example.invalid', true],
    ['https://outer.invalid/?x=1#https://a&b:secret@example.invalid', true],
    ['https://outer.invalid/#/share?u=https://a&b:secret@example.invalid', true],
    ['https://outer.invalid/#note?x/https://a&b:secret@example.invalid', true],
  ])('%s: %s', (text, expected) => {
    expect(hasCredentialLink(text)).toBe(expected);
  });
});
