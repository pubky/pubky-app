// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Membership } from '../social.types';
import type { History, SocialView } from '../social.view';
import { postKnownAbsent } from './presence';

// A post id is its creation time in microseconds, in Crockford base32: 13 characters.
const POST_2026 = '0035QZPT4QG00';

/** The library's tests import nothing from the app, so its opaque cast is not at hand: the view reads only these. */
const partialView = (view: Pick<SocialView, 'membershipOf' | 'historyOf' | 'postDeleted'>): SocialView =>
  view as SocialView;

function viewOf(membership: Membership | null, history: Partial<History> = {}, deleted = false): SocialView {
  return partialView({
    membershipOf: () => membership,
    historyOf: () => ({ complete: false, sinceMs: null, held: false, ...history }),
    postDeleted: () => deleted,
  });
}

describe('postKnownAbsent', () => {
  it('proves a post absent when its author is loaded back to its time, or it is deleted, or its id is no post id', () => {
    expect(postKnownAbsent(viewOf('member', { complete: true }), 'ann', POST_2026)).toBe(true);
    expect(postKnownAbsent(viewOf('member', { sinceMs: 0 }), 'ann', POST_2026)).toBe(true);
    expect(postKnownAbsent(viewOf(null, {}, true), 'ann', POST_2026)).toBe(true);
    expect(postKnownAbsent(viewOf(null), 'ann', 'not-a-post-id')).toBe(true);
  });

  it('proves nothing of an author not read, or read only from after the post', () => {
    expect(postKnownAbsent(viewOf(null), 'ann', POST_2026)).toBe(false);
    expect(postKnownAbsent(viewOf('referenced', { complete: true }), 'ann', POST_2026)).toBe(false);
    expect(postKnownAbsent(viewOf('member', { sinceMs: Number.MAX_SAFE_INTEGER }), 'ann', POST_2026)).toBe(false);
  });
});
