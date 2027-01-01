import { describe, expect, it } from 'vitest';
import { getTweetRouteUrl, isTweetId } from './tweet';

describe('isTweetId', () => {
  it.each(['1', '20', '9'.repeat(18), '2134303361801277697', '9223372036854775807'])('accepts %j', (id) => {
    expect(isTweetId(id)).toBe(true);
  });

  it.each([null, undefined, '', '0', '0123', 'abc', '20a', '1'.repeat(20), '20/..'])('rejects %j', (id) => {
    expect(isTweetId(id)).toBe(false);
  });

  it.each(['9223372036854775808', '9'.repeat(19)])('rejects %j above the signed 64-bit maximum', (id) => {
    expect(isTweetId(id)).toBe(false);
  });
});

describe('getTweetRouteUrl', () => {
  it('points at the app’s own route', () => {
    expect(getTweetRouteUrl('20')).toBe('/api/tweet/20');
  });
});
