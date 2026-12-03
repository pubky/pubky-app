import { describe, expect, it } from 'vitest';
import { getCategoryPlayers, isListedPlayer, isRankedOrder, PlayerCategory, PlayerProvider } from './playerCategories';

describe('isListedPlayer', () => {
  it('is true for a service of the Players list only', () => {
    expect(isListedPlayer(PlayerProvider.SPOTIFY)).toBe(true);
    expect(isListedPlayer(PlayerProvider.AUDIO_FILE)).toBe(false);
    expect(isListedPlayer('card')).toBe(false);
    expect(isListedPlayer('napster')).toBe(false);
    expect(isListedPlayer('toString')).toBe(false);
  });
});

describe('isRankedOrder', () => {
  it('is true with a service in the order after Card, or without Card', () => {
    expect(isRankedOrder(['tidal'])).toBe(true);
    expect(isRankedOrder(['tidal', 'card', 'spotify'])).toBe(true);
    expect(isRankedOrder(['card', 'youtube'])).toBe(true);
  });

  it('is false with no service, or none after Card (Card moved alone)', () => {
    expect(isRankedOrder([])).toBe(false);
    expect(isRankedOrder(['card'])).toBe(false);
    expect(isRankedOrder(['youtube', 'vimeo', 'card'])).toBe(false);
    expect(isRankedOrder(['youtube', 'card', 'napster'])).toBe(false);
  });
});

describe('getCategoryPlayers', () => {
  const media = { playerOrder: ['tidal', 'card', 'spotify'], hiddenPlayers: ['youtube'] };

  it('uses the players every kind falls back to until a kind has its own', () => {
    expect(getCategoryPlayers(media, PlayerCategory.MUSIC)).toEqual({
      playerOrder: ['tidal', 'card', 'spotify'],
      hiddenPlayers: ['youtube'],
    });
    expect(getCategoryPlayers(media, PlayerCategory.VIDEO)).toEqual({
      playerOrder: ['tidal', 'card', 'spotify'],
      hiddenPlayers: ['youtube'],
    });
  });

  it('puts Podcasts’ built-in player first until the viewer orders Podcasts', () => {
    expect(getCategoryPlayers(media, PlayerCategory.PODCASTS)).toEqual({
      playerOrder: ['card', 'tidal', 'spotify'],
      hiddenPlayers: ['youtube'],
    });
    expect(getCategoryPlayers({ playerOrder: [], hiddenPlayers: [] }, PlayerCategory.PODCASTS).playerOrder).toEqual([
      'card',
    ]);
  });

  it('keeps Podcasts in Auto when the services were never ranked (only Card moved)', () => {
    const auto = { playerOrder: ['youtube', 'spotify', 'card'], hiddenPlayers: [] };
    expect(getCategoryPlayers(auto, PlayerCategory.PODCASTS).playerOrder).toEqual(['card']);
  });

  it('uses a kind’s own players once set, also with the built-in player moved down', () => {
    const own = { ...media, players: { podcasts: { order: ['spotify'], hidden: [] } } };
    expect(getCategoryPlayers(own, PlayerCategory.PODCASTS)).toEqual({ playerOrder: ['spotify'], hiddenPlayers: [] });
    expect(getCategoryPlayers(own, PlayerCategory.MUSIC).playerOrder).toEqual(['tidal', 'card', 'spotify']);
  });
});
