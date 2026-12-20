import { describe, expect, it } from 'vitest';
import { getTweetRouteUrl, isTweetId } from './tweet';

describe('isTweetId', () => {
  it.each(['20', '2134303361801277697', '9223372036854775807'])('accepts %j', (id) => {
    expect(isTweetId(id)).toBe(true);
  });

  it.each([null, undefined, '', '0', '0123', 'abc', '20a', '1'.repeat(20), '20/..'])('rejects %j', (id) => {
    expect(isTweetId(id)).toBe(false);
  });
});

describe('getTweetRouteUrl', () => {
  it('points at the app’s own route', () => {
    expect(getTweetRouteUrl('20')).toBe('/api/tweet/20');
  });
});
