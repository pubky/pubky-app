import { describe, expect, it } from 'vitest';
import { getFramePlayer } from '@/libs/utils/mediaPlayback';
import { Vimeo } from '@/molecules/PostLinkEmbeds/Providers/Vimeo/ProviderVimeo';
import { Youtube } from '@/molecules/PostLinkEmbeds/Providers/Youtube/ProviderYoutube';
import musicFixture from '@/services/pinakes/fixtures/by-uri.music-recording.json';
import type { TPinakesAlsoOn, TPinakesEmbed } from '@/services/pinakes/pinakes.types';
import { CARD_PLAYER, PlayerCategory, PlayerProvider, PROVIDER_NAMES } from './playerCategories';
import {
  getAudioPlayer,
  getEmbedTarget,
  getOwnPlayer,
  getPlayerCategory,
  getPlayerList,
  getPlayerTarget,
  getPlayerTargets,
  getUpFrontTarget,
  isCardFirst,
  isCardFirstFor,
  isPlayable,
  isPlayerRemoved,
  readFrameHeight,
  showsEmbedImage,
} from './resourcePlayer.utils';

const card = (uri: string, alsoOn: TPinakesAlsoOn[] = [], status = 'ok') => ({ uri, status, also_on: alsoOn });

describe('getPlayerTarget', () => {
  it('builds a youtube-nocookie player from a watch link, dropping everything else', () => {
    const target = getPlayerTarget('https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=abc&t=10');
    expect(target?.provider).toBe(PlayerProvider.YOUTUBE);
    expect(target?.src).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&autoplay=1&rel=0');
    expect(target?.layout).toEqual({ kind: 'video' });
  });

  it('plays a YouTube playlist as a video series', () => {
    const target = getPlayerTarget('https://www.youtube.com/playlist?list=OLAK5uy_kNhM2yaBTOVwrcZJepB1C9P3-n5_Sfy5c');
    expect(target?.src).toContain(
      'https://www.youtube-nocookie.com/embed/videoseries?list=OLAK5uy_kNhM2yaBTOVwrcZJepB1C9P3-n5_Sfy5c',
    );
  });

  it('reads Spotify kinds with their documented heights', () => {
    expect(getPlayerTarget('https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq?si=x')).toMatchObject({
      src: 'https://open.spotify.com/embed/track/69kOkLUCkxIZYexIgSG8rq',
      layout: { kind: 'audio', height: 152, dockHeight: 80 },
    });
    expect(getPlayerTarget('https://open.spotify.com/intl-de/show/2VRS1IJCTn2Nlkg33ZVfkM')?.layout).toEqual({
      kind: 'audio',
      height: 352,
      dockHeight: 80,
    });
  });

  it('starts Spotify and TIDAL on our press by their embed messages; Mixcloud needs a press inside', () => {
    expect(getPlayerTarget('https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq')).toMatchObject({
      autoplay: true,
      start: { origin: 'https://open.spotify.com', message: { command: 'play' }, readyType: 'ready' },
    });
    expect(getPlayerTarget('https://tidal.com/browse/track/77646168')).toMatchObject({
      autoplay: true,
      start: { origin: 'https://embed.tidal.com', message: '{"commandName":"play"}' },
    });
    const mixcloud = getPlayerTarget('https://www.mixcloud.com/spartacus/party-time/');
    expect(mixcloud?.autoplay).toBe(false);
    expect(mixcloud?.start).toBeUndefined();
    expect(getPlayerTarget('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.start).toBeUndefined();
  });

  it('builds SoundCloud, Mixcloud, TIDAL and Vimeo players from links', () => {
    expect(getPlayerTarget('https://soundcloud.com/forss/flickermood')?.src).toBe(
      'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fforss%2Fflickermood&auto_play=true&visual=false&show_teaser=false',
    );
    expect(
      getPlayerTarget('https://soundcloud.com/daftpunkofficialmusic/sets/random-access-memories-4')?.layout,
    ).toEqual({
      kind: 'audio',
      height: 450,
      dockHeight: 166,
    });
    expect(getPlayerTarget('https://www.mixcloud.com/spartacus/party-time/')?.src).toBe(
      'https://www.mixcloud.com/widget/iframe/?feed=https%3A%2F%2Fwww.mixcloud.com%2Fspartacus%2Fparty-time%2F&hide_cover=1&autoplay=1',
    );
    expect(getPlayerTarget('https://tidal.com/track/490851477')?.src).toBe(
      'https://embed.tidal.com/tracks/490851477?hideOverlays=true',
    );
    expect(getPlayerTarget('https://tidal.com/browse/album/20115556')?.layout).toEqual({
      kind: 'audio',
      height: 275,
      dockHeight: 120,
    });
    expect(getPlayerTarget('https://vimeo.com/1084537')?.src).toBe(
      'https://player.vimeo.com/video/1084537?autoplay=1&dnt=1',
    );
  });

  it('plays an artist’s links: YouTube channel uploads, SoundCloud profile, Deezer top tracks', () => {
    expect(getPlayerTarget('https://www.youtube.com/channel/UCZpHk06_nhe7C6n0tD1mt_w')).toMatchObject({
      provider: PlayerProvider.YOUTUBE,
      link: 'https://www.youtube.com/channel/UCZpHk06_nhe7C6n0tD1mt_w',
      src: 'https://www.youtube-nocookie.com/embed/videoseries?list=UUZpHk06_nhe7C6n0tD1mt_w&enablejsapi=1&autoplay=1&rel=0',
    });
    expect(getPlayerTarget('https://soundcloud.com/sefadj')).toMatchObject({
      provider: PlayerProvider.SOUNDCLOUD,
      link: 'https://soundcloud.com/sefadj',
      layout: { kind: 'audio', height: 450 },
    });
    expect(getPlayerTarget('https://www.youtube.com/channel/UCZpHk06_nhe7C6n0tD1mt_w/videos')?.link).toBe(
      'https://www.youtube.com/channel/UCZpHk06_nhe7C6n0tD1mt_w',
    );
    expect(getPlayerTarget('https://soundcloud.com/discover')).toBeNull();
    expect(getPlayerTarget('https://soundcloud.com/settings')).toBeNull();
    expect(getPlayerTarget('https://soundcloud.com/sefadj/tracks')).toBeNull();
    expect(getPlayerTarget('https://www.deezer.com/artist/13142371')).toMatchObject({
      provider: PlayerProvider.DEEZER,
      name: 'Deezer',
      src: 'https://widget.deezer.com/widget/dark/artist/13142371/top_tracks',
      autoplay: false,
    });
    expect(getPlayerTarget('https://www.deezer.com/en/album/320429237')?.src).toBe(
      'https://widget.deezer.com/widget/dark/album/320429237',
    );
  });

  it.each(['track', 'album', 'video', 'playlist'])('plays a TIDAL %s share link (`/u`)', (kind) => {
    const id = kind === 'playlist' ? '0f4f2a2a-6c8a-4b2e-9d55-4d5c1a3b9e10' : '3524506';
    const target = getPlayerTarget(`https://tidal.com/${kind}/${id}/u`);
    expect(target?.provider).toBe(PlayerProvider.TIDAL);
    expect(target?.link).toBe(`https://tidal.com/browse/${kind}/${id}`);
    expect(target?.src).toBe(`https://embed.tidal.com/${kind}s/${id}${kind === 'video' ? '' : '?hideOverlays=true'}`);
    expect(getPlayerTarget(`https://tidal.com/browse/${kind}/${id}/u/`)?.link).toBe(target?.link);
  });

  it('keeps every audio player at a phone-sized height in the dock', () => {
    const links = [
      'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
      'https://soundcloud.com/daftpunkofficialmusic/sets/random-access-memories-4',
      'https://soundcloud.com/sefadj',
      'https://www.mixcloud.com/spartacus/party-time/',
      'https://tidal.com/browse/album/20115556',
      'https://www.deezer.com/album/320429237',
      'https://example.com/files/episode.mp3',
    ];
    const dockHeights = links.map((link) => {
      const layout = getPlayerTarget(link)?.layout;
      return layout?.kind === 'audio' ? (layout.dockHeight ?? layout.height) : null;
    });
    dockHeights.forEach((height) => expect(height).toBeLessThanOrEqual(166));
  });

  it('plays Apple Music songs, albums and playlists in Apple’s embed, which needs a press inside', () => {
    expect(getPlayerTarget('https://music.apple.com/song/1440717826')).toMatchObject({
      provider: PlayerProvider.APPLE_MUSIC,
      name: 'Apple Music',
      link: 'https://music.apple.com/us/song/1440717826',
      src: 'https://embed.music.apple.com/us/song/1440717826',
      layout: { kind: 'audio', height: 175, dockHeight: 175 },
      autoplay: false,
    });
    // An album's song (`?i=`) is that song.
    expect(getPlayerTarget('https://music.apple.com/de/album/random-access-memories/617154241?i=617154366')?.src).toBe(
      'https://embed.music.apple.com/de/song/617154366',
    );
    expect(getPlayerTarget('https://music.apple.com/us/album/random-access-memories/617154241')).toMatchObject({
      src: 'https://embed.music.apple.com/us/album/617154241',
      layout: { kind: 'audio', height: 450 },
    });
    expect(
      getPlayerTarget('https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb')?.src,
    ).toBe('https://embed.music.apple.com/us/playlist/pl.f4d106fed2bd41149aaacabb233eb5eb');
  });

  it('plays Apple Podcasts shows and episodes in Apple’s embed', () => {
    expect(
      getPlayerTarget('https://podcasts.apple.com/us/podcast/lightning-in-x402/id1415720320?i=1000792990676'),
    ).toMatchObject({
      provider: PlayerProvider.APPLE_PODCASTS,
      name: 'Apple Podcasts',
      link: 'https://podcasts.apple.com/us/podcast/id1415720320?i=1000792990676',
      src: 'https://embed.podcasts.apple.com/us/episode/1000792990676',
      layout: { kind: 'audio', height: 175 },
      autoplay: false,
    });
    expect(getPlayerTarget('https://podcasts.apple.com/us/podcast/darknet-diaries/id1296350485')).toMatchObject({
      src: 'https://embed.podcasts.apple.com/us/podcast/1296350485',
      layout: { kind: 'audio', height: 175 },
    });
  });

  it('plays a plain https audio file in the app audio player', () => {
    expect(getPlayerTarget('https://example.com/files/episode.mp3')).toMatchObject({ element: 'audio' });
  });

  it('names a plain audio file by its host, as any service with no name from Pinakes', () => {
    expect(getPlayerTarget('https://www.example.com/files/episode.mp3')?.name).toBe('example.com');
    expect(getAudioPlayer('https://cdn.example.com/a.mp3').name).toBe('cdn.example.com');
    // `www.com` is a host of its own (`getServiceName`).
    expect(getAudioPlayer('https://www.com/a.mp3').name).toBe('www.com');
  });

  it.each([
    'http://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq',
    'https://open.spotify.com.evil.example/track/69kOkLUCkxIZYexIgSG8rq',
    'https://user:pw@www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com:8443/watch?v=dQw4w9WgXcQ',
    'https://soundcloud.com/discover/sets/x',
    'https://soundcloud.com/forss/likes',
    'https://www.deezer.com/episode/320429237',
    'https://tidal.com/artist/7429906',
    'https://tidal.com/track/3524506/x',
    'https://music.apple.com/us/artist/daft-punk/5468295',
    'https://music.apple.com/us/playlist/x/1440717826',
    'https://podcasts.apple.com/us/podcast/darknet-diaries/1296350485',
    'https://tycho.bandcamp.com/album/dive',
    'https://www.youtube.com/@Sefaofficial',
    'javascript:alert(1)',
  ])('offers no player for %s', (link) => {
    expect(getPlayerTarget(link)).toBeNull();
  });
});

describe('getPlayerTargets', () => {
  it('lists one player per service: own link first, then Also on in Pinakes’ order', () => {
    const targets = getPlayerTargets(
      card('https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq', [
        { uri: 'https://www.deezer.com/track/67238735', site: 'Deezer' },
        { uri: 'https://tidal.com/track/20115564', site: 'TIDAL', derived: true },
        { uri: 'https://www.youtube.com/watch?v=5NV6Rdv1a3I', site: 'YouTube' },
        { uri: 'https://open.spotify.com/track/118Opfz7qv2KA1g3Pmyk9T', site: 'Spotify', derived: true },
        { uri: 'https://www.youtube.com/watch?v=4D7u5KF7SP8', site: 'YouTube', derived: true },
      ] as TPinakesAlsoOn[]),
    );
    // Every player starts on a press inside it: no service goes first for starting on ours.
    expect(targets.map((target) => target.provider)).toEqual([
      PlayerProvider.SPOTIFY,
      PlayerProvider.DEEZER,
      PlayerProvider.TIDAL,
      PlayerProvider.YOUTUBE,
    ]);
    expect(targets[3].link).toBe('https://www.youtube.com/watch?v=5NV6Rdv1a3I');
  });

  it('keeps a card’s own Deezer link first', () => {
    const targets = getPlayerTargets(
      card('https://www.deezer.com/album/320429237', [
        { uri: 'https://open.spotify.com/album/4LH4d3cOWNNsVw41Gqt2kv', site: 'Spotify' },
      ] as TPinakesAlsoOn[]),
    );
    expect(targets.map((target) => target.provider)).toEqual([PlayerProvider.DEEZER, PlayerProvider.SPOTIFY]);
  });

  it('skips the own link of a card that is gone upstream', () => {
    const targets = getPlayerTargets(
      card(
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        [{ uri: 'https://vimeo.com/1084537' }] as TPinakesAlsoOn[],
        'missing',
      ),
    );
    expect(targets.map((target) => target.provider)).toEqual([PlayerProvider.VIMEO]);
  });

  it('plays the link as written first when a player takes it', () => {
    const tidal = { ...card('https://tidal.com/track/3524506'), aliases: [] };
    expect(getPlayerTargets(tidal, { href: 'https://tidal.com/album/3524505' })[0]?.link).toBe(
      'https://tidal.com/browse/album/3524505',
    );
  });

  it('falls back to the card’s canonical link, then its aliases, when the written link has no player', () => {
    const tidal = { ...card('https://tidal.com/track/3524506'), aliases: [] };
    expect(getPlayerTargets(tidal, { href: 'http://tidal.com/track/3524506' })[0]?.link).toBe(
      'https://tidal.com/browse/track/3524506',
    );
    const aliased = { ...card('https://example.com/song'), aliases: ['https://tidal.com/track/3524506'] };
    expect(getPlayerTargets(aliased, { href: 'https://example.com/s/1' }).map((target) => target.link)).toEqual([
      'https://tidal.com/browse/track/3524506',
    ]);
  });

  it('offers no own player for a missing card, whatever its written link', () => {
    const gone = { ...card('https://tidal.com/track/3524506', [], 'missing'), aliases: [] };
    expect(getPlayerTargets(gone, { href: 'https://tidal.com/track/3524506' })).toEqual([]);
  });

  it('offers nothing for a card on services we do not embed', () => {
    expect(getPlayerTargets(card('https://tycho.bandcamp.com/album/dive'))).toEqual([]);
  });

  describe('with the viewer’s Players', () => {
    const song = card('https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq', [
      { uri: 'https://tycho.bandcamp.com/track/awake', site: 'Bandcamp' },
      { uri: 'https://www.youtube.com/watch?v=5NV6Rdv1a3I', site: 'YouTube' },
      { uri: 'https://tidal.com/track/20115564', site: 'TIDAL' },
    ] as TPinakesAlsoOn[]);
    const providers = (playerOrder: string[], hiddenPlayers: string[] = []) =>
      getPlayerTargets(song, { players: { playerOrder, hiddenPlayers } }).map((target) => target.provider);
    const auto = [PlayerProvider.SPOTIFY, PlayerProvider.YOUTUBE, PlayerProvider.TIDAL];

    it('orders the card’s services by the viewer’s order', () => {
      expect(providers(['tidal', 'youtube', 'spotify'])).toEqual([
        PlayerProvider.TIDAL,
        PlayerProvider.YOUTUBE,
        PlayerProvider.SPOTIFY,
      ]);
    });

    it('puts the services not in the order after those that are, in the Auto order', () => {
      expect(providers(['tidal'])).toEqual([PlayerProvider.TIDAL, PlayerProvider.SPOTIFY, PlayerProvider.YOUTUBE]);
      // A service a later version adds is in no order yet.
      expect(providers(['youtube', 'deezer', 'napster'])).toEqual([
        PlayerProvider.YOUTUBE,
        PlayerProvider.SPOTIFY,
        PlayerProvider.TIDAL,
      ]);
    });

    it('keeps the Auto order with no order (never reordered), or none given', () => {
      expect(providers([])).toEqual(auto);
      expect(getPlayerTargets(song).map((target) => target.provider)).toEqual(auto);
    });

    it('leaves out the services the viewer removed, the card’s own link’s too', () => {
      expect(providers([], ['spotify'])).toEqual([PlayerProvider.YOUTUBE, PlayerProvider.TIDAL]);
      expect(providers(['tidal', 'youtube'], ['tidal'])).toEqual([PlayerProvider.YOUTUBE, PlayerProvider.SPOTIFY]);
    });

    it('offers nothing when every service the card is on is removed', () => {
      expect(providers([], ['spotify', 'youtube', 'tidal'])).toEqual([]);
    });

    it('keeps a plain audio file, which is no service, after the ranked ones', () => {
      const episode = card('https://example.com/episode.mp3', [
        { uri: 'https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk', site: 'Spotify' },
      ] as TPinakesAlsoOn[]);
      const ranked = getPlayerTargets(episode, {
        players: { playerOrder: Object.keys(PROVIDER_NAMES), hiddenPlayers: ['youtube'] },
      });
      expect(ranked.map((target) => target.provider)).toEqual([PlayerProvider.SPOTIFY, PlayerProvider.AUDIO_FILE]);
    });
  });
});

describe('getPlayerList', () => {
  const ALL = Object.keys(PROVIDER_NAMES);

  it('lists every service in the default order, none removed, with no order', () => {
    expect(getPlayerList({ playerOrder: [], hiddenPlayers: [] })).toEqual({
      shown: [...ALL, CARD_PLAYER],
      removed: [],
    });
  });

  it('shows the viewer’s order first, then the services not in it, and the removed ones apart', () => {
    expect(getPlayerList({ playerOrder: ['tidal', 'spotify'], hiddenPlayers: ['youtube'] })).toEqual({
      shown: [
        'tidal',
        'spotify',
        'vimeo',
        'soundcloud',
        'mixcloud',
        'deezer',
        'apple-music',
        'apple-podcasts',
        CARD_PLAYER,
      ],
      removed: ['youtube'],
    });
  });

  it('shows a service a later version adds at the end, and leaves out ids it does not play', () => {
    const order = ['deezer', 'tidal', 'mixcloud', 'soundcloud', 'spotify', 'napster', 'vimeo'];
    expect(getPlayerList({ playerOrder: order, hiddenPlayers: ['bandcamp'] })).toEqual({
      shown: [
        'deezer',
        'tidal',
        'mixcloud',
        'soundcloud',
        'spotify',
        'vimeo',
        'youtube',
        'apple-music',
        'apple-podcasts',
        CARD_PLAYER,
      ],
      removed: [],
    });
  });

  it('can have every service removed', () => {
    expect(getPlayerList({ playerOrder: [], hiddenPlayers: ALL })).toEqual({ shown: [CARD_PLAYER], removed: ALL });
  });

  it('shows Card (no player) where the viewer put it, and never as removed', () => {
    expect(getPlayerList({ playerOrder: ['tidal', 'card'], hiddenPlayers: ['card', 'youtube'] })).toEqual({
      shown: [
        'tidal',
        CARD_PLAYER,
        'vimeo',
        'spotify',
        'soundcloud',
        'mixcloud',
        'deezer',
        'apple-music',
        'apple-podcasts',
      ],
      removed: ['youtube'],
    });
  });
});

describe('isCardFirst', () => {
  it('is false without Card in the order (Auto, or never moved)', () => {
    expect(isCardFirst(PlayerProvider.SPOTIFY, [])).toBe(false);
    expect(isCardFirst(PlayerProvider.SPOTIFY, ['tidal', 'spotify'])).toBe(false);
  });

  it('is true when Card ranks above the service, or the service is not in the order', () => {
    expect(isCardFirst(PlayerProvider.SPOTIFY, ['card'])).toBe(true);
    expect(isCardFirst(PlayerProvider.SPOTIFY, ['tidal', 'card', 'spotify'])).toBe(true);
    expect(isCardFirst(PlayerProvider.DEEZER, ['tidal', 'card', 'spotify'])).toBe(true);
  });

  it('is false when the service ranks above Card', () => {
    expect(isCardFirst(PlayerProvider.TIDAL, ['tidal', 'card', 'spotify'])).toBe(false);
  });

  it('is false for a plain audio file: no service in the list', () => {
    expect(isCardFirst(PlayerProvider.AUDIO_FILE, ['card'])).toBe(false);
  });

  it('leaves the order of the services alone (getPlayerTargets)', () => {
    const song = card('https://open.spotify.com/track/1YQWosTIljIvxAgHWTp7KP', [
      { uri: 'https://tidal.com/track/490851477', site: 'TIDAL' },
    ]);
    const providers = (playerOrder: string[]) =>
      getPlayerTargets(song, { players: { playerOrder, hiddenPlayers: [] } }).map((target) => target.provider);

    expect(providers(['card'])).toEqual(providers([]));
    // Card moved alone saves the services above it: still Auto.
    expect(providers(['tidal', 'card'])).toEqual(providers([]));
    expect(providers(['tidal', 'card', 'spotify'])).toEqual([PlayerProvider.TIDAL, PlayerProvider.SPOTIFY]);
  });

  it('keeps the shared link’s service first when only Card moved, and shows the card for one below it', () => {
    const song = card('https://www.deezer.com/track/67238735', [
      { uri: 'https://www.youtube.com/watch?v=5NV6Rdv1a3I', site: 'YouTube' },
    ] as TPinakesAlsoOn[]);
    const playerOrder = ['youtube', 'vimeo', 'spotify', 'card'];
    const [first] = getPlayerTargets(song, { players: { playerOrder, hiddenPlayers: [] } });

    expect(first.provider).toBe(PlayerProvider.DEEZER);
    expect(isCardFirst(first.provider, playerOrder)).toBe(true);
  });
});

describe('getUpFrontTarget', () => {
  it.each([
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://open.spotify.com/track/1YQWosTIljIvxAgHWTp7KP',
    'https://soundcloud.com/artist/track',
    'https://www.mixcloud.com/artist/mix/',
    'https://tidal.com/browse/track/77646168',
    'https://www.deezer.com/track/3135556',
  ])('keeps %s’s player, without what starts it on load', (link) => {
    const target = getPlayerTarget(link)!;
    const upFront = getUpFrontTarget(target);
    const src = new URL(upFront.src);
    expect(upFront.provider).toBe(target.provider);
    expect(src.searchParams.has('autoplay')).toBe(false);
    expect(src.searchParams.has('auto_play')).toBe(false);
    expect(upFront.start).toBeUndefined();
    expect(upFront.autoplay).toBe(false);
  });

  it('keeps a plain audio file in the app audio player, which then does not start on its own', () => {
    const upFront = getUpFrontTarget(getPlayerTarget('https://example.com/a.mp3')!);
    expect(upFront.element).toBe('audio');
    expect(upFront.src).toBe('https://example.com/a.mp3');
    expect(upFront.autoplay).toBe(false);
  });
});

/**
 * The YouTube upload of Get Lucky as Pinakes reads it:
 * a `VideoObject` with no facts, on Spotify, Deezer and TIDAL as tracks and on Apple Music.
 */
const YOUTUBE_GET_LUCKY = {
  ...musicFixture,
  uri: 'https://www.youtube.com/watch?v=5NV6Rdv1a3I',
  site: 'YouTube',
  type: 'VideoObject',
  type_path: ['Thing', 'CreativeWork', 'MediaObject', 'VideoObject'],
  facts: null,
  also_on: [
    { uri: 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq', site: 'Spotify' },
    { uri: 'https://www.deezer.com/track/67238735', site: 'Deezer' },
    { uri: 'https://tidal.com/track/20115564', site: 'TIDAL' },
    { uri: 'https://music.apple.com/song/617154366', site: 'Apple Music' },
  ],
};

describe('isPlayable', () => {
  const typed = (uri: string, type: string, typePath: string[], alsoOn: string[] = []) => ({
    uri,
    type,
    type_path: ['Thing', ...typePath, type],
    also_on: alsoOn.map((link) => ({ uri: link })),
    aliases: [],
  });
  const SPOTIFY_TRACK = 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq';

  it('is any card whose own link is on a service with a player: a video, a song, an artist’s page', () => {
    expect(isPlayable(YOUTUBE_GET_LUCKY)).toBe(true);
    expect(isPlayable(typed('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'VideoObject', ['CreativeWork']))).toBe(
      true,
    );
    expect(isPlayable(typed('https://www.deezer.com/artist/804443', 'Person', []))).toBe(true);
    expect(isPlayable(typed('https://soundcloud.com/forss/flickermood', 'CreativeWork', []))).toBe(true);
    expect(
      isPlayable(typed('https://podcasts.apple.com/us/podcast/x/id1296350485', 'PodcastSeries', ['CreativeWork'])),
    ).toBe(true);
  });

  it('reads the link as written, then the canonical link and its other spellings', () => {
    const page = typed('https://example.com/watch/1', 'WebPage', ['CreativeWork']);
    expect(isPlayable(page)).toBe(false);
    expect(isPlayable(page, 'https://vimeo.com/1084537')).toBe(true);
    expect(isPlayable({ ...page, aliases: ['https://vimeo.com/1084537'] })).toBe(true);
  });

  it('is no generic link, even a recording, album or episode that plays on its Also on services', () => {
    const recording = 'https://musicbrainz.org/recording/833f00e1-781f-4edd-90e4-e52712618862';
    expect(isPlayable(typed(recording, 'MusicRecording', ['CreativeWork'], [SPOTIFY_TRACK]))).toBe(false);
    expect(
      isPlayable(typed('https://musicbrainz.org/release-group/1', 'MusicAlbum', ['CreativeWork', 'MusicPlaylist'])),
    ).toBe(false);
    expect(
      isPlayable(typed('https://podcastindex.org/podcast/1?episode=2', 'PodcastEpisode', ['CreativeWork', 'Episode'])),
    ).toBe(false);
  });

  it('is no generic link about something else, whatever services it is on: an artist, an article, a post, a place', () => {
    const artist = typed('https://musicbrainz.org/artist/b5416a54', 'Person', [], [SPOTIFY_TRACK]);
    expect(isPlayable(artist)).toBe(false);
    expect(
      isPlayable(typed('https://en.wikipedia.org/wiki/Sum_41', 'Article', ['CreativeWork'], [SPOTIFY_TRACK])),
    ).toBe(false);
    expect(
      isPlayable(
        typed(
          'https://x.com/a/status/1',
          'SocialMediaPosting',
          ['CreativeWork'],
          ['https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
        ),
      ),
    ).toBe(false);
    expect(isPlayable(typed('https://www.openstreetmap.org/node/1', 'Place', []))).toBe(false);
  });
});

describe('getPlayerTargets in Pinakes’ order', () => {
  // A link with no player (MusicBrainz), on Deezer (no start on our press) before Spotify.
  const song = card('https://musicbrainz.org/recording/b1a9c0e9-d987-4042-ae91-78d6a3267d69', [
    { uri: 'https://www.deezer.com/track/4329888262', site: 'Deezer' },
    { uri: 'https://open.spotify.com/track/2OBofMJx94NryV2SK8p8Zf', site: 'Spotify' },
  ]);

  it('keeps Also on in Pinakes’ order, not the services that start on our press first', () => {
    expect(getPlayerTargets(song).map((target) => target.provider)).toEqual(['deezer', 'spotify']);
  });

  it('still puts the viewer’s first player first', () => {
    const players = { playerOrder: ['spotify'], hiddenPlayers: [] };
    expect(getPlayerTargets(song, { players }).map((target) => target.provider)).toEqual(['spotify', 'deezer']);
  });
});

describe('getPlayerCategory', () => {
  const card = (type: string | null, type_path: string[] = []) => ({ type, type_path });

  it('reads the kind from the card’s type, the nearest first', () => {
    expect(getPlayerCategory(card('MusicRecording'))).toBe(PlayerCategory.MUSIC);
    expect(getPlayerCategory(card('MusicGroup', ['Thing', 'Organization', 'PerformingGroup', 'MusicGroup']))).toBe(
      PlayerCategory.MUSIC,
    );
    expect(getPlayerCategory(card('PodcastSeries'), PlayerProvider.SPOTIFY)).toBe(PlayerCategory.PODCASTS);
    expect(getPlayerCategory(card(null, ['Thing', 'CreativeWork', 'Episode', 'PodcastEpisode']))).toBe(
      PlayerCategory.PODCASTS,
    );
    expect(getPlayerCategory(card('Movie'), PlayerProvider.YOUTUBE)).toBe(PlayerCategory.VIDEO);
    expect(getPlayerCategory(card('VideoObject'), PlayerProvider.SPOTIFY)).toBe(PlayerCategory.VIDEO);
  });

  it('falls back to the kind of the service it plays on first, else Music', () => {
    expect(getPlayerCategory(card('WebPage'), PlayerProvider.YOUTUBE)).toBe(PlayerCategory.VIDEO);
    expect(getPlayerCategory(card(null), PlayerProvider.APPLE_PODCASTS)).toBe(PlayerCategory.PODCASTS);
    expect(getPlayerCategory(card('Person'), PlayerProvider.TIDAL)).toBe(PlayerCategory.MUSIC);
    expect(getPlayerCategory(null)).toBe(PlayerCategory.MUSIC);
  });
});

describe('isPlayerRemoved', () => {
  const media = {
    playerOrder: [],
    hiddenPlayers: ['vimeo'],
    players: { music: { order: [], hidden: ['youtube'] } },
  };
  const card = (type: string | null) => ({ type, type_path: [] });

  it('reads the Players of the card’s kind, not of the service’s own', () => {
    // YouTube removed from Music and kept in Video: a YouTube link typed as a song never plays there.
    expect(isPlayerRemoved(media, card('MusicRecording'), PlayerProvider.YOUTUBE)).toBe(true);
    expect(isPlayerRemoved(media, card('VideoObject'), PlayerProvider.YOUTUBE)).toBe(false);
  });

  it('falls back to the service’s own kind for a card without one, and without a card', () => {
    expect(isPlayerRemoved(media, card('WebPage'), PlayerProvider.YOUTUBE)).toBe(false);
    expect(isPlayerRemoved(media, null, PlayerProvider.YOUTUBE)).toBe(false);
    // A kind with no list of its own uses the ones every kind falls back to.
    expect(isPlayerRemoved(media, null, PlayerProvider.VIMEO)).toBe(true);
  });

  it('is never so for a link on no service', () => {
    expect(isPlayerRemoved(media, card('MusicRecording'), undefined)).toBe(false);
  });
});

describe('isCardFirstFor', () => {
  it('puts a podcast’s built-in player first only when the podcast plays in its card', () => {
    expect(isCardFirstFor(PlayerCategory.PODCASTS, PlayerProvider.APPLE_PODCASTS, ['card'], true)).toBe(true);
    expect(isCardFirstFor(PlayerCategory.PODCASTS, PlayerProvider.APPLE_PODCASTS, ['card'], false)).toBe(false);
    expect(isCardFirstFor(PlayerCategory.PODCASTS, PlayerProvider.SPOTIFY, ['spotify', 'card'], true)).toBe(false);
    expect(isCardFirstFor(PlayerCategory.MUSIC, PlayerProvider.SPOTIFY, ['card'], false)).toBe(true);
    expect(isCardFirstFor(PlayerCategory.VIDEO, PlayerProvider.YOUTUBE, [], false)).toBe(false);
  });
});

describe('getPlayerList for one kind', () => {
  it('lists only that kind’s services, its order first', () => {
    const services = [PlayerProvider.YOUTUBE, PlayerProvider.SPOTIFY, PlayerProvider.APPLE_PODCASTS] as const;
    expect(getPlayerList({ playerOrder: ['card', 'tidal', 'spotify'], hiddenPlayers: ['youtube'] }, services)).toEqual({
      shown: [CARD_PLAYER, PlayerProvider.SPOTIFY, PlayerProvider.APPLE_PODCASTS],
      removed: [PlayerProvider.YOUTUBE],
    });
  });
});

describe('getPlayerTargets with matches by metadata (kind maybe)', () => {
  // A label's YouTube upload: Pinakes found Deezer and TIDAL by artist, title and length (maybes), and
  // Spotify by its ISRC (exact), listed by service name as Pinakes lists derived links.
  const DEEZER_MAYBE: TPinakesAlsoOn = {
    uri: 'https://www.deezer.com/track/67238735',
    site: 'Deezer',
    derived: true,
    via: 'youtube_match',
    kind: 'maybe',
  };
  const SPOTIFY_EXACT: TPinakesAlsoOn = {
    uri: 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq',
    site: 'Spotify',
    derived: true,
    via: 'musicbrainz',
  };
  const TIDAL_MAYBE: TPinakesAlsoOn = {
    uri: 'https://tidal.com/track/20115564',
    site: 'TIDAL',
    derived: true,
    via: 'youtube_match',
    kind: 'maybe',
  };
  const generic = 'https://musicbrainz.org/recording/b1a9c0e9-d987-4042-ae91-78d6a3267d69';

  it('lists the exact links’ players first, then the matches, marked maybe', () => {
    const targets = getPlayerTargets(card(generic, [DEEZER_MAYBE, SPOTIFY_EXACT, TIDAL_MAYBE]));
    expect(targets.map((target) => [target.provider, Boolean(target.maybe)])).toEqual([
      [PlayerProvider.SPOTIFY, false],
      [PlayerProvider.DEEZER, true],
      [PlayerProvider.TIDAL, true],
    ]);
  });

  it('keeps a match after every exact link whatever the viewer’s order, which still orders each part', () => {
    const players = { playerOrder: ['tidal', 'deezer', 'youtube', 'spotify'], hiddenPlayers: [] };
    const own = card('https://www.youtube.com/watch?v=5NV6Rdv1a3I', [DEEZER_MAYBE, SPOTIFY_EXACT, TIDAL_MAYBE]);
    expect(getPlayerTargets(own, { players }).map((target) => target.provider)).toEqual([
      PlayerProvider.YOUTUBE,
      PlayerProvider.SPOTIFY,
      PlayerProvider.TIDAL,
      PlayerProvider.DEEZER,
    ]);
  });

  it('plays a service’s exact link over its match', () => {
    const exactDeezer: TPinakesAlsoOn = { id: 'd', uri: 'https://www.deezer.com/track/3135556', site: 'Deezer' };
    const targets = getPlayerTargets(card(generic, [DEEZER_MAYBE, exactDeezer]));
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({ link: 'https://www.deezer.com/track/3135556' });
    expect(targets[0].maybe).toBeUndefined();
  });

  it('still offers a match where no exact link has a player', () => {
    const targets = getPlayerTargets(card(generic, [DEEZER_MAYBE]));
    expect(targets.map((target) => [target.provider, target.maybe])).toEqual([[PlayerProvider.DEEZER, true]]);
  });

  it('leaves a card with exact links only as it was: no player marked maybe', () => {
    const targets = getPlayerTargets(card(generic, [SPOTIFY_EXACT, { ...TIDAL_MAYBE, kind: undefined }]));
    expect(targets.map((target) => target.provider)).toEqual([PlayerProvider.SPOTIFY, PlayerProvider.TIDAL]);
    expect(targets.some((target) => 'maybe' in target)).toBe(false);
  });
});

describe('from Pinakes’ embed', () => {
  const PLAYER_ALLOW = [
    'accelerometer',
    'autoplay',
    'clipboard-write',
    'encrypted-media',
    'gyroscope',
    'picture-in-picture',
    'web-share',
  ];
  const spotify: TPinakesEmbed = {
    provider: 'spotify',
    kind: 'audio',
    src: 'https://open.spotify.com/embed/track/69kOkLUCkxIZYexIgSG8rq',
    height: 152,
    aspect: null,
    allow: PLAYER_ALLOW,
    autoplay_param: null,
  };
  const youtube: TPinakesEmbed = {
    provider: 'youtube',
    kind: 'video',
    src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&rel=0',
    height: null,
    aspect: 1.7778,
    allow: PLAYER_ALLOW,
    autoplay_param: 'autoplay=1',
  };
  const toot: TPinakesEmbed = {
    provider: 'mastodon',
    kind: 'post',
    src: 'https://mastodon.social/@Mastodon/117466985005297414/embed',
    height: null,
    aspect: null,
    allow: [],
    autoplay_param: null,
  };
  const map: TPinakesEmbed = {
    provider: 'openstreetmap',
    kind: 'map',
    src: 'https://www.openstreetmap.org/export/embed.html?bbox=8.9%2C45.9%2C9.0%2C46.1&layer=mapnik&marker=46.0%2C8.95',
    height: null,
    aspect: 1.7778,
    allow: [],
    autoplay_param: null,
  };

  it('gives the player the link gave, from Pinakes’ address, with the app’s start command and dock height', () => {
    const link = 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq';
    const fromEmbed = getEmbedTarget(spotify, link);
    expect(fromEmbed).toEqual(getPlayerTarget(link));
  });

  it('loads TIDAL’s plain player from Pinakes’ address, and keeps a TIDAL video’s overlays', () => {
    const id = '77646168';
    const track: TPinakesEmbed = {
      ...spotify,
      provider: 'tidal',
      src: `https://embed.tidal.com/tracks/${id}`,
      height: 120,
    };
    expect(getEmbedTarget(track, `https://tidal.com/browse/track/${id}`)?.src).toBe(
      `https://embed.tidal.com/tracks/${id}?hideOverlays=true`,
    );
    const video: TPinakesEmbed = {
      ...youtube,
      provider: 'tidal',
      src: `https://embed.tidal.com/videos/${id}`,
      autoplay_param: null,
    };
    expect(getEmbedTarget(video, `https://tidal.com/browse/video/${id}`)?.src).toBe(
      `https://embed.tidal.com/videos/${id}`,
    );
  });

  /** pinakes#139's adapters (`embed::link`): the embed it serves for each link. */
  const ADAPTERS: [string, TPinakesEmbed][] = [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', youtube],
    [
      'https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
      {
        ...youtube,
        src: 'https://www.youtube-nocookie.com/embed/videoseries?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI&enablejsapi=1&rel=0',
      },
    ],
    [
      'https://www.youtube.com/channel/UC_kRDKYrUlrbtrSiyu5Tflg',
      {
        ...youtube,
        src: 'https://www.youtube-nocookie.com/embed/videoseries?list=UU_kRDKYrUlrbtrSiyu5Tflg&enablejsapi=1&rel=0',
      },
    ],
    [
      'https://vimeo.com/76979871',
      { ...youtube, provider: 'vimeo', src: 'https://player.vimeo.com/video/76979871?dnt=1' },
    ],
    [
      'https://open.spotify.com/track/003vvx7Niy0yvhvHt4a68B',
      { ...spotify, src: 'https://open.spotify.com/embed/track/003vvx7Niy0yvhvHt4a68B' },
    ],
    [
      'https://open.spotify.com/artist/1dfeR4HaWDbWqFHLkxsg1d',
      { ...spotify, src: 'https://open.spotify.com/embed/artist/1dfeR4HaWDbWqFHLkxsg1d', height: 352 },
    ],
    [
      'https://soundcloud.com/radiohead/creep',
      {
        ...spotify,
        provider: 'soundcloud',
        src: 'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fradiohead%2Fcreep&visual=false&show_teaser=false',
        height: 166,
        autoplay_param: 'auto_play=true',
      },
    ],
    [
      'https://soundcloud.com/user-1/sets/a-set',
      {
        ...spotify,
        provider: 'soundcloud',
        src: 'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fuser-1%2Fsets%2Fa-set&visual=false&show_teaser=false',
        height: 450,
        autoplay_param: 'auto_play=true',
      },
    ],
    [
      'https://www.mixcloud.com/spartacus/party-time/',
      {
        ...spotify,
        provider: 'mixcloud',
        src: 'https://www.mixcloud.com/widget/iframe/?feed=https%3A%2F%2Fwww.mixcloud.com%2Fspartacus%2Fparty-time%2F&hide_cover=1',
        height: 120,
      },
    ],
    [
      'https://tidal.com/track/551040646',
      {
        ...spotify,
        provider: 'tidal',
        src: 'https://embed.tidal.com/tracks/551040646',
        height: 120,
        allow: ['autoplay', 'clipboard-write', 'encrypted-media', 'fullscreen', 'web-share'],
      },
    ],
    [
      'https://tidal.com/video/123456',
      {
        ...spotify,
        provider: 'tidal',
        kind: 'video',
        src: 'https://embed.tidal.com/videos/123456',
        height: null,
        aspect: 1.7778,
        allow: ['autoplay', 'clipboard-write', 'encrypted-media', 'fullscreen', 'web-share'],
      },
    ],
    [
      'https://www.deezer.com/fr/track/3135556',
      {
        ...spotify,
        provider: 'deezer',
        src: 'https://widget.deezer.com/widget/dark/track/3135556',
        height: 150,
        allow: ['clipboard-write', 'encrypted-media'],
      },
    ],
    [
      'https://music.apple.com/gb/album/ok-computer/1097861387?i=1097862062',
      {
        ...spotify,
        provider: 'apple-music',
        src: 'https://embed.music.apple.com/gb/song/1097862062',
        height: 175,
        allow: ['autoplay', 'clipboard-write', 'encrypted-media', 'fullscreen'],
      },
    ],
    [
      'https://podcasts.apple.com/us/podcast/the-home-depot/id1050462261?i=1000789467893',
      {
        ...spotify,
        provider: 'apple-podcasts',
        src: 'https://embed.podcasts.apple.com/us/episode/1000789467893',
        height: 175,
        allow: ['autoplay', 'clipboard-write', 'encrypted-media', 'fullscreen'],
      },
    ],
  ];
  /** A frame address with its query in order, so two spellings of one address compare equal. */
  const sorted = (src: string) => {
    const url = new URL(src);
    url.searchParams.sort();
    return url.href;
  };
  /** A feature list as a set: Apple's own code writes `autoplay *` where Pinakes names `autoplay`. */
  const features = (allow: string) =>
    allow
      .split(';')
      .map((feature) => feature.trim().split(' ')[0])
      .sort();

  it.each(ADAPTERS)('plays %s as the player the link gave', (link, embed) => {
    const legacy = getPlayerTarget(link);
    const target = getEmbedTarget(embed, link);
    expect(legacy && target).toBeTruthy();
    if (!legacy || !target) return;
    expect(sorted(getUpFrontTarget(target).src)).toBe(sorted(getUpFrontTarget(legacy).src));
    expect(target.provider).toBe(legacy.provider);
    expect(target.name).toBe(legacy.name);
    expect(target.autoplay).toBe(legacy.autoplay);
    expect(target.start).toEqual(legacy.start);
    expect(features(target.allow)).toEqual(features(legacy.allow));
    if (legacy.layout.kind === 'audio') {
      expect(target.layout).toEqual(legacy.layout);
    } else {
      expect(target.layout).toEqual({ kind: 'video', aspect: 1.7778 });
    }
    expect(target.frame).toBeUndefined();
  });

  // Outside the card player's table of embed hosts: a post's own YouTube and Vimeo embeds and the
  // page's pause name these hosts themselves. They have to stay the ones the card player frames.
  it.each([
    ['YouTube', Youtube, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['Vimeo', Vimeo, 'https://vimeo.com/76979871'],
  ] as const)('frames a post’s own %s embed on the host the card player frames that link on', (_, provider, link) => {
    const own = provider.parseEmbed(link);
    const target = getPlayerTarget(link);
    expect(own && target).toBeTruthy();
    if (!own || !target) return;
    expect(new URL(own.value).origin).toBe(new URL(target.src).origin);
  });

  it.each([
    ['youtube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['vimeo', 'https://vimeo.com/76979871'],
    ['soundcloud', 'https://soundcloud.com/radiohead/creep'],
    ['spotify', 'https://open.spotify.com/track/003vvx7Niy0yvhvHt4a68B'],
  ] as const)('is the %s player the page can pause, at the address the card player frames', (player, link) => {
    const target = getPlayerTarget(link);
    expect(target && getFramePlayer(target.src)).toEqual({ player, origin: target && new URL(target.src).origin });
  });

  it('adds the autoplay parameter only for a press on Play: up front, the address the link gave', () => {
    const link = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const target = getEmbedTarget(youtube, link);
    expect(target?.src).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&rel=0&autoplay=1');
    expect(target?.autoplay).toBe(true);
    expect(target?.layout).toEqual({ kind: 'video', aspect: 1.7778 });
    const legacy = getPlayerTarget(link);
    expect(target && getUpFrontTarget(target).src).toBe(legacy && getUpFrontTarget(legacy).src);
  });

  it('reads every player from the card and its Also on, never from the links', () => {
    const tidal = { ...spotify, provider: 'tidal', src: 'https://embed.tidal.com/tracks/20115564', height: 120 };
    const targets = getPlayerTargets({
      ...card('https://musicbrainz.org/recording/0e2fd1c1-0000-0000-0000-000000000000', [
        { uri: 'https://tidal.com/track/20115564', site: 'TIDAL', embed: tidal },
        // Pinakes names no frame for this link: none, whatever the link looks like.
        { uri: 'https://www.deezer.com/track/67238735', site: 'Deezer', embed: null },
      ]),
      embed: null,
    });
    expect(targets.map((target) => [target.provider, target.src])).toEqual([
      ['tidal', 'https://embed.tidal.com/tracks/20115564?hideOverlays=true'],
    ]);
    expect(targets[0].start).toEqual({
      origin: 'https://embed.tidal.com',
      message: JSON.stringify({ commandName: 'play' }),
    });
  });

  it('builds from the links only for a Pinakes without the field', () => {
    const old = card('https://www.example.org/song', [
      { uri: 'https://www.deezer.com/track/67238735', site: 'Deezer' },
    ]);
    expect(getPlayerTargets(old).map((target) => target.provider)).toEqual([PlayerProvider.DEEZER]);
  });

  it('shows a Mastodon post in its own frame up front, which never docks', () => {
    const post = {
      ...card('https://mastodon.social/@Mastodon/117466985005297414'),
      embed: toot,
      site: 'mastodon.social',
    };
    const own = getOwnPlayer(post);
    expect(own).toMatchObject({
      provider: 'mastodon',
      name: 'mastodon.social',
      frame: 'post',
      layout: { kind: 'audio', height: 420 },
      allow: '',
    });
    expect(isPlayable(post)).toBe(true);
  });

  it('puts a place’s card first, its map in the switch', () => {
    const place = { ...card('https://www.openstreetmap.org/node/240109189'), embed: map, site: 'OpenStreetMap' };
    expect(getOwnPlayer(place)).toBeNull();
    expect(getPlayerTargets(place)).toMatchObject([{ provider: 'openstreetmap', frame: 'map', name: 'OpenStreetMap' }]);
  });

  it('shows an article’s document frame up front, as a post’s', () => {
    const rich: TPinakesEmbed = {
      ...toot,
      provider: 'blog.example',
      kind: 'rich',
      src: 'https://blog.example/post/embed/',
    };
    const article = { ...card('https://blog.example/post/'), embed: rich, site: 'A Blog' };
    expect(getOwnPlayer(article)).toMatchObject({ provider: 'blog.example', frame: 'rich' });
    expect(isPlayable(article)).toBe(true);
    expect(getPlayerTargets(article)).toMatchObject([{ provider: 'blog.example', frame: 'rich' }]);
  });

  it('keeps a plain audio file’s own player when Pinakes names no frame', () => {
    const file = { ...card('https://files.example/episode.mp3'), embed: null };
    expect(getOwnPlayer(file)).toMatchObject({ provider: PlayerProvider.AUDIO_FILE, element: 'audio' });
    const listed = getPlayerTargets({
      ...card('https://www.example.org/show', [
        { uri: 'https://files.example/one.mp3', site: 'files.example', embed: null },
      ]),
      embed: null,
    });
    expect(listed.map((target) => target.element)).toEqual(['audio']);
  });

  it('opens the link as written, Pinakes’ frame for the card', () => {
    const track = { ...card('isrc:GBAYE0601498'), embed: spotify, aliases: ['https://open.spotify.com/track/x'] };
    expect(getOwnPlayer(track, 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq')?.link).toBe(
      'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq',
    );
    expect(getOwnPlayer(track)?.link).toBe('https://open.spotify.com/track/x');
  });

  describe('a link that names where it starts', () => {
    const vimeo: TPinakesEmbed = {
      ...youtube,
      provider: 'vimeo',
      src: 'https://player.vimeo.com/video/76979871?dnt=1',
      autoplay_param: 'autoplay=1',
    };
    const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const start = (target: { src: string } | null | undefined) =>
      target ? new URL(target.src).searchParams.get('start') : undefined;

    it('starts a YouTube video where its link says, as the platform’s own embed does', () => {
      const own = Youtube.parseEmbed(`${VIDEO}&t=1m30s`);
      expect(own?.value).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90&enablejsapi=1');

      // From Pinakes' frame, and built from the link for a Pinakes without the field.
      const withEmbed = { ...card(VIDEO), embed: youtube };
      expect(getOwnPlayer(withEmbed, `${VIDEO}&t=1m30s`)?.src).toBe(
        'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&rel=0&autoplay=1&start=90',
      );
      expect(getOwnPlayer(card(VIDEO), `${VIDEO}&t=1m30s`)?.src).toBe(
        'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&autoplay=1&rel=0&start=90',
      );
      expect(start(getOwnPlayer(card(VIDEO), 'https://youtu.be/dQw4w9WgXcQ?t=90'))).toBe('90');
      expect(start(getPlayerTargets(withEmbed, { href: `${VIDEO}&t=90s` })[0])).toBe('90');
    });

    it('starts a Vimeo video where its link says, as the platform’s own embed does', () => {
      const link = 'https://vimeo.com/76979871#t=1m30s';
      expect(Vimeo.parseEmbed(link)?.value).toBe('https://player.vimeo.com/video/76979871#t=90s');

      expect(getOwnPlayer({ ...card('https://vimeo.com/76979871'), embed: vimeo }, link)?.src).toBe(
        'https://player.vimeo.com/video/76979871?dnt=1&autoplay=1#t=90s',
      );
      expect(getOwnPlayer(card('https://vimeo.com/76979871'), link)?.src).toBe(
        'https://player.vimeo.com/video/76979871?autoplay=1&dnt=1#t=90s',
      );
    });

    it('keeps the start in a player shown up front, without what starts it on load', () => {
      const target = getOwnPlayer({ ...card(VIDEO), embed: youtube }, `${VIDEO}&t=90`);
      expect(target && getUpFrontTarget(target).src).toBe(
        'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&rel=0&start=90',
      );
    });

    it('adds none for a link that names none, a start at zero, or a player of another video', () => {
      const withEmbed = { ...card(VIDEO), embed: youtube };
      expect(start(getOwnPlayer(withEmbed, VIDEO))).toBeNull();
      expect(start(getOwnPlayer(withEmbed, `${VIDEO}&t=0`))).toBeNull();
      expect(start(getOwnPlayer(withEmbed, `${VIDEO}&t=soon`))).toBeNull();
      // The frame Pinakes names plays another video than the link as written.
      expect(start(getOwnPlayer(withEmbed, 'https://www.youtube.com/watch?v=9bZkp7q19f0&t=90'))).toBeNull();
      // Only the card's own player is the link as written: never one of its Also on.
      const song = {
        ...card('https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq', [
          { uri: VIDEO, site: 'YouTube', embed: youtube },
        ]),
        embed: spotify,
      };
      const targets = getPlayerTargets(song, { href: `${VIDEO}&t=90` });
      expect(targets.map((target) => start(target))).toEqual([null, null]);
    });
  });

  it('gives a frame only the features the app allows, and no address on a port or this app', () => {
    const asks = { ...toot, kind: 'rich', allow: ['camera', 'autoplay; microphone *', 'fullscreen', 'geolocation'] };
    expect(getEmbedTarget(asks, 'https://a.example/1')?.allow).toBe('fullscreen');
    expect(
      getEmbedTarget({ ...toot, src: 'https://mastodon.social:8443/@a/1/embed' }, 'https://a.example/1'),
    ).toBeNull();
    expect(getEmbedTarget({ ...toot, src: `https://${window.location.hostname}/x` }, 'https://a.example/1')).toBeNull();
  });

  it('names a player of a service the app does not list after its site', () => {
    const podcast: TPinakesEmbed = {
      ...spotify,
      provider: 'podbean',
      src: 'https://www.podbean.com/player-v2/?i=abc',
      height: 150,
    };
    expect(getEmbedTarget(podcast, 'https://show.podbean.com/e/one/', 'Podbean')).toMatchObject({
      provider: 'podbean',
      name: 'Podbean',
      layout: { kind: 'audio', height: 150 },
      autoplay: false,
    });
  });

  it('names an unlisted frame by the site Pinakes sends, else by its frame’s host', () => {
    const podbean: TPinakesEmbed = { ...spotify, provider: 'podbean', src: 'https://www.podbean.com/player-v2/?i=abc' };
    const link = 'https://show.podbean.com/e/one/';
    expect(getEmbedTarget(podbean, link, '  Podbean ')?.name).toBe('Podbean');
    expect(getEmbedTarget(podbean, link, ' ')?.name).toBe('podbean.com');
    expect(getEmbedTarget(podbean, link, null)?.name).toBe('podbean.com');
    expect(getEmbedTarget(podbean, link)?.name).toBe('podbean.com');
    expect(getEmbedTarget({ ...podbean, src: 'https://www.com/player' }, link)?.name).toBe('www.com');
  });

  it('names one of the app’s players by its id (Pinakes’ `provider`), whatever the link’s site is called', () => {
    expect(getEmbedTarget(youtube, 'https://blog.example/post/', 'A Blog')?.name).toBe(PROVIDER_NAMES.youtube);
    expect(getEmbedTarget(spotify, 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq')?.name).toBe('Spotify');
  });

  it('frames each listed service from its own embed host, as Pinakes serves it', () => {
    const listed = new Set<string>();
    for (const [link, embed] of ADAPTERS) {
      const target = getEmbedTarget(embed, link);
      expect(target).toMatchObject({ provider: embed.provider, link });
      expect(new URL(target!.src).origin).toBe(new URL(embed.src).origin);
      listed.add(embed.provider);
    }
    // Every service of the Players list has its host pinned.
    expect([...listed].sort()).toEqual(Object.keys(PROVIDER_NAMES).sort());
  });

  it('never frames another host under a listed service’s name: the link’s own player stands in, else none', () => {
    for (const [link, embed] of ADAPTERS) {
      const own = new URL(embed.src);
      const foreign = [
        `https://frames.example${own.pathname}${own.search}`,
        // A host that only starts or ends like the service's.
        `https://${own.hostname}.frames.example${own.pathname}`,
        `https://frames-${own.hostname}${own.pathname}`,
      ];
      for (const src of foreign) {
        // The player the app builds from the link itself, on the service's own host.
        const target = getEmbedTarget({ ...embed, src }, link);
        expect(target).toEqual(getPlayerTarget(link));
        expect(new URL(target!.src).origin).toBe(own.origin);
        // A link no parser of the app takes gets no frame at all.
        expect(getEmbedTarget({ ...embed, src }, 'https://blog.example/post/')).toBeNull();
      }
    }
  });

  it('keeps any https host for a frame of a provider the app does not list', () => {
    const podbean: TPinakesEmbed = { ...spotify, provider: 'podbean', src: 'https://frames.example/player?i=abc' };
    expect(getEmbedTarget(podbean, 'https://show.podbean.com/e/one/')).toMatchObject({
      provider: 'podbean',
      src: 'https://frames.example/player?i=abc',
    });
    expect(
      getEmbedTarget({ ...toot, src: 'https://social.example/@a/1/embed' }, 'https://social.example/@a/1'),
    ).toMatchObject({ provider: 'mastodon', frame: 'post' });
  });

  it('leaves X to its own component, and refuses an address that is not https', () => {
    const x = { ...toot, provider: 'x', src: 'https://platform.twitter.com/embed/Tweet.html?id=20&dnt=true' };
    expect(getEmbedTarget(x, 'https://x.com/jack/status/20')).toBeNull();
    expect(
      getEmbedTarget({ ...toot, src: 'http://mastodon.social/@a/1/embed' }, 'https://mastodon.social/@a/1'),
    ).toBeNull();
    expect(getEmbedTarget({ ...toot, src: 'javascript:alert(1)' }, 'https://mastodon.social/@a/1')).toBeNull();
  });
});

describe('showsEmbedImage', () => {
  const VIDEO_TYPE = { type: 'VideoObject', type_path: ['Thing', 'CreativeWork', 'MediaObject', 'VideoObject'] };
  const youtube: TPinakesEmbed = {
    provider: 'youtube',
    kind: 'video',
    src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&rel=0',
    height: null,
    aspect: 1.7778,
    allow: ['autoplay'],
    autoplay_param: 'autoplay=1',
  };
  const xPost: TPinakesEmbed = {
    provider: 'x',
    kind: 'post',
    src: 'https://platform.twitter.com/embed/Tweet.html?id=20&dnt=true',
    height: null,
    aspect: null,
    allow: [],
    autoplay_param: null,
  };

  it('is true for a video with a player and for a video post, where the embed stands', () => {
    expect(showsEmbedImage({ ...card('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), ...VIDEO_TYPE })).toBe(true);
    expect(showsEmbedImage({ ...card('https://example.org/talk'), ...VIDEO_TYPE, embed: youtube })).toBe(true);
    expect(showsEmbedImage({ ...card('https://x.com/a/status/1'), ...VIDEO_TYPE, embed: xPost })).toBe(true);
  });

  it('is false for a video with no player, a song on a video service, and every other card', () => {
    expect(showsEmbedImage({ ...card('https://letterboxd.com/film/the-matrix/'), ...VIDEO_TYPE, embed: null })).toBe(
      false,
    );
    expect(
      showsEmbedImage({
        ...card('https://www.youtube.com/watch?v=bEV_7OjtFVk'),
        type: 'MusicRecording',
        type_path: ['Thing', 'CreativeWork', 'MusicRecording'],
      }),
    ).toBe(false);
    expect(
      showsEmbedImage({
        ...card('https://luma.com/376whqyw'),
        type: 'Event',
        type_path: ['Thing', 'Event'],
        embed: null,
      }),
    ).toBe(false);
    expect(
      showsEmbedImage({
        ...card('https://x.com/jack/status/20'),
        type: 'SocialMediaPosting',
        type_path: ['Thing', 'CreativeWork', 'Article', 'SocialMediaPosting'],
        embed: xPost,
      }),
    ).toBe(false);
  });

  it('reads the Video kind from the type alone: a channel, a web page or an article with a video in Also on stays small', () => {
    expect(
      showsEmbedImage({
        ...card('https://www.youtube.com/channel/UCuAXFkgsw1L7xaCfnd5JJOw'),
        type: 'WebPage',
        type_path: [],
      }),
    ).toBe(false);
    const alsoOnVideo = [{ uri: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', site: 'YouTube' }] as TPinakesAlsoOn[];
    expect(
      showsEmbedImage({
        ...card('https://en.wikipedia.org/wiki/Bitcoin', alsoOnVideo),
        type: 'Article',
        type_path: ['Thing', 'CreativeWork', 'Article'],
      }),
    ).toBe(false);
  });

  it('counts an exact Also on video, never a match by metadata, a rich frame or a gone post', () => {
    const trailer = { uri: 'https://www.youtube.com/watch?v=vKQi3bBA1y8', site: 'YouTube' } as TPinakesAlsoOn;
    const film = { ...card('https://letterboxd.com/film/the-matrix/', [trailer]), ...VIDEO_TYPE, embed: null };
    expect(showsEmbedImage(film)).toBe(true);
    expect(showsEmbedImage({ ...film, also_on: [{ ...trailer, kind: 'maybe' } as TPinakesAlsoOn] })).toBe(false);
    const slides: TPinakesEmbed = {
      ...xPost,
      provider: 'speaker-deck',
      kind: 'rich',
      src: 'https://speakerdeck.com/player/1',
    };
    expect(showsEmbedImage({ ...card('https://speakerdeck.com/a/b'), ...VIDEO_TYPE, embed: slides })).toBe(false);
    const toot: TPinakesEmbed = { ...xPost, provider: 'mastodon', src: 'https://mastodon.social/@a/1/embed' };
    expect(showsEmbedImage({ ...card('https://mastodon.social/@a/1'), ...VIDEO_TYPE, embed: toot })).toBe(true);
    expect(
      showsEmbedImage({ ...card('https://mastodon.social/@a/1', [], 'missing'), ...VIDEO_TYPE, embed: toot }),
    ).toBe(false);
  });

  it('is true for a post shown from its card that carries a video; a post’s photo stays small', () => {
    const post = {
      ...card('https://x.com/jack/status/20'),
      type: 'SocialMediaPosting',
      type_path: ['Thing', 'CreativeWork', 'Article', 'SocialMediaPosting'],
    };
    expect(showsEmbedImage(post, { isPostVideo: true })).toBe(true);
    expect(showsEmbedImage(post)).toBe(false);
  });
});

describe('readFrameHeight', () => {
  const INSTAGRAM = { provider: 'instagram', frame: 'post' as const };
  const measure = (height: unknown) => JSON.stringify({ type: 'MEASURE', details: { height } });

  it('reads the height Instagram’s post frame asks for, from Instagram’s origin only', () => {
    expect(readFrameHeight(INSTAGRAM, 'https://www.instagram.com', measure(612.4))).toBe(613);
    expect(readFrameHeight(INSTAGRAM, 'https://www.instagram.com', { type: 'MEASURE', details: { height: 500 } })).toBe(
      500,
    );
    expect(readFrameHeight(INSTAGRAM, 'https://evil.example', measure(612))).toBeNull();
    expect(readFrameHeight(INSTAGRAM, 'https://www.instagram.com', measure(1e6))).toBe(2000);
  });

  it('is null for another message, a height that is no positive number, or another frame', () => {
    const origin = 'https://www.instagram.com';
    expect(readFrameHeight(INSTAGRAM, origin, JSON.stringify({ type: 'MOUNTED', details: { height: 1 } }))).toBeNull();
    expect(readFrameHeight(INSTAGRAM, origin, measure(0))).toBeNull();
    expect(readFrameHeight(INSTAGRAM, origin, measure('612'))).toBeNull();
    expect(readFrameHeight(INSTAGRAM, origin, 'not json')).toBeNull();
    expect(readFrameHeight(INSTAGRAM, origin, null)).toBeNull();
    expect(readFrameHeight({ provider: 'mastodon', frame: 'post' }, origin, measure(612))).toBeNull();
    expect(readFrameHeight({ provider: 'instagram', frame: 'map' }, origin, measure(612))).toBeNull();
  });
});
