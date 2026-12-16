import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getResourceRoute } from '@/app/routes';
import { usePinakesGroup } from '@/hooks/usePinakesGroup/usePinakesGroup';
import { useResourceRowCounts } from '@/hooks/useResourceRowCounts/useResourceRowCounts';
import bookFixture from '@/services/pinakes/fixtures/by-uri.book.json';
import natureArticleFixture from '@/services/pinakes/fixtures/by-uri.nature-article.json';
import type { TPinakesAlsoOn, TPinakesCard, TPinakesGroupDetail } from '@/services/pinakes/pinakes.types';
import { englishTranslations } from '@/test-utils/english-messages';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import { ResourceAlsoOnList } from './ResourceAlsoOnList';

const MAYBE_ALSO_ON_NOTE = englishTranslations('ResourceCard')('matchedByTitleAndLength');

vi.mock('@/hooks/usePinakesGroup/usePinakesGroup', () => ({ usePinakesGroup: vi.fn() }));
vi.mock('@/hooks/useResourceRowCounts/useResourceRowCounts', () => ({ useResourceRowCounts: vi.fn() }));

type TListCard = React.ComponentProps<typeof ResourceAlsoOnList>['card'];

const GROUP_ID = 'g1';
/** The page's card: a video on YouTube, on no other service until a test says so. */
const CARD: TListCard = {
  id: 'r1',
  uri: 'https://www.youtube.com/watch?v=aaaaaaaaaaa',
  site: 'YouTube',
  refs: [],
  also_on: [],
  group: null,
  open_in: [],
};

/** A link on another service, on a host of its own. */
const on = (site: string, extra: Partial<TPinakesAlsoOn> = {}): TPinakesAlsoOn => ({
  uri: `https://${site.toLowerCase().replace(/\W+/g, '')}.example/track/1`,
  site,
  ...extra,
});
const maybe = (site: string) => on(site, { derived: true, via: 'itunes_song', kind: 'maybe' });
/** A group member people shared on Pubky. */
const member = (id: string, site: string, uri = on(site).uri): TPinakesCard => ({
  id,
  uri,
  status: 'ok',
  type: 'MusicRecording',
  type_path: ['Thing', 'CreativeWork', 'MusicRecording'],
  site,
  also_on: [],
  open_in: [],
  refs: [],
  collections: 0,
});
const groupOf = (members: TPinakesCard[]): TPinakesGroupDetail => ({
  id: GROUP_ID,
  curated: false,
  keys: [],
  members,
});

const section = () => screen.getByTestId('resource-also-on-list');
const rows = () => within(section()).getAllByTestId('resource-also-on-list-row');
const rowNames = () => rows().map((row) => row.textContent);
const toggle = () => within(section()).getByTestId('resource-also-on-list-toggle');

describe('ResourceAlsoOnList', () => {
  const mockGroup = vi.mocked(usePinakesGroup);
  const mockRowCounts = vi.mocked(useResourceRowCounts);
  let browserLanguages: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGroup.mockReturnValue({ data: null, isLoading: false, isError: false });
    // No link read: no row shows counts.
    mockRowCounts.mockReturnValue(null);
    browserLanguages = vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['en']);
  });

  afterEach(() => {
    browserLanguages.mockRestore();
  });

  describe('rows per service', () => {
    it('shows nothing for a card on no other service', () => {
      const { container, rerender } = render(<ResourceAlsoOnList card={CARD} />);
      expect(container).toBeEmptyDOMElement();

      // Its own service and its own link are no other service.
      const own = [{ uri: 'https://youtu.be/aaaaaaaaaaa', site: 'YouTube' }, { uri: CARD.uri }];
      rerender(<ResourceAlsoOnList card={{ ...CARD, also_on: own }} />);
      expect(container).toBeEmptyDOMElement();
    });

    it('lists one row per other service in Pinakes’ order, never the card’s own service', () => {
      const spotify = on('Spotify');
      const also_on = [
        spotify,
        { uri: 'https://music.youtube.com/watch?v=aaaaaaaaaaa', site: 'YouTube' },
        { uri: 'https://spotify.example/track/2', site: 'Spotify' },
        on('Deezer'),
      ];
      render(<ResourceAlsoOnList card={{ ...CARD, also_on }} />);

      expect(within(section()).getByRole('heading', { level: 2 })).toHaveTextContent('Also on · 2');
      expect(rowNames()).toEqual(['Spotify', 'Deezer']);
      // A row opens its link's page on Pubky; the ↗ beside it leaves for the service.
      const [page, out] = within(rows()[0]).getAllByRole('link');
      expect(page).toHaveAccessibleName('Spotify');
      expect(page).toHaveAttribute('href', getResourceRoute(spotify.uri));
      expect(out).toBe(within(rows()[0]).getByTestId('resource-also-on-list-row-external'));
      expect(out).toHaveAttribute('href', spotify.uri);
    });

    it('adds the group’s other members for the services Pinakes has no link for', () => {
      mockGroup.mockReturnValue({
        data: groupOf([
          member(CARD.id, 'YouTube', CARD.uri),
          member('r2', 'TIDAL'),
          member('r3', 'Spotify', 'https://spotify.example/track/9'),
        ]),
        isLoading: false,
        isError: false,
      });
      render(<ResourceAlsoOnList card={{ ...CARD, group: { id: GROUP_ID, size: 3 }, also_on: [on('Spotify')] }} />);

      expect(mockGroup).toHaveBeenLastCalledWith(GROUP_ID);
      // Spotify once, by Pinakes' link; TIDAL from the group; never the card itself.
      expect(rowNames()).toEqual(['Spotify', 'TIDAL']);
      const [spotify] = within(rows()[0]).getAllByRole('link');
      expect(spotify).toHaveAttribute('href', getResourceRoute(on('Spotify').uri));
      const [tidal] = within(rows()[1]).getAllByRole('link');
      expect(tidal).toHaveAttribute('title', 'TIDAL · Shared on Pubky');
    });

    it('lists Also on alone while the group is read, and reads no group for a card outside one', () => {
      mockGroup.mockReturnValue({ data: undefined, isLoading: true, isError: false });
      const { unmount } = render(
        <ResourceAlsoOnList card={{ ...CARD, group: { id: GROUP_ID, size: 3 }, also_on: [on('Spotify')] }} />,
      );
      expect(rowNames()).toEqual(['Spotify']);
      unmount();

      render(<ResourceAlsoOnList card={{ ...CARD, also_on: [on('Spotify')] }} />);
      expect(mockGroup.mock.calls.at(-1)?.[0]).toBeFalsy();
      expect(rowNames()).toEqual(['Spotify']);
    });

    it('shows a service in several languages as one row, in the viewer’s language', () => {
      const english = { uri: 'https://en.wikipedia.org/wiki/Example', site: 'Wikipedia (en)' };
      const german = { uri: 'https://de.wikipedia.org/wiki/Beispiel', site: 'Wikipedia (de)' };
      render(<ResourceAlsoOnList card={{ ...CARD, also_on: [german, english, on('Spotify')] }} />);

      expect(within(section()).getByRole('heading', { level: 2 })).toHaveTextContent('Also on · 2');
      expect(rows()).toHaveLength(2);
      const [wikipedia] = within(rows()[0]).getAllByRole('link');
      // The viewer's one language of the two: no select, so the name says which.
      expect(wikipedia).toHaveAccessibleName('Wikipedia (en)');
      expect(within(rows()[0]).queryByRole('combobox')).not.toBeInTheDocument();
      expect(wikipedia).toHaveAttribute('href', getResourceRoute(english.uri));
      expect(within(rows()[1]).getAllByRole('link')[0]).toHaveAccessibleName('Spotify');
    });

    describe('an identifier people wrote a web link for', () => {
      /** The lion's GBIF entry on its Wikipedia page. */
      const GBIF_LION_PAGE = 'https://www.gbif.org/species/5219404';
      const GBIF_LION: TPinakesAlsoOn = { uri: 'gbif:species/5219404', refs: [GBIF_LION_PAGE], site: 'GBIF' };
      /** The book of `by-uri.book.json` as an entry: an ISBN with no site, written as its Open Library page too. */
      const ISBN_BOOK_PAGE = 'https://openlibrary.org/isbn/9780140328721';
      const ISBN_BOOK: TPinakesAlsoOn = {
        id: bookFixture.id,
        uri: bookFixture.uri,
        site: bookFixture.site,
        refs: [...bookFixture.refs, ISBN_BOOK_PAGE],
      };

      it('is that link’s row: named by its service, opening that link’s page, with a ↗ to the service', () => {
        render(<ResourceAlsoOnList card={{ ...CARD, also_on: [GBIF_LION, ISBN_BOOK] }} />);

        // The name alone: no id under it.
        expect(rowNames()).toEqual(['GBIF', 'openlibrary.org']);
        const [gbifPage, gbifOut] = within(rows()[0]).getAllByRole('link');
        expect(gbifPage).toHaveAccessibleName('GBIF');
        expect(gbifPage).toHaveAttribute('href', getResourceRoute(GBIF_LION_PAGE));
        expect(gbifPage).toHaveAttribute('title', 'GBIF');
        expect(gbifOut).toHaveAccessibleName('Open in GBIF');
        expect(gbifOut).toHaveAttribute('href', GBIF_LION_PAGE);
        expect(within(rows()[0]).getByTestId('resource-source-favicon')).toHaveAttribute(
          'src',
          expect.stringMatching(/\/api\/favicon\?host=www\.gbif\.org$/),
        );
        const [isbnPage, isbnOut] = within(rows()[1]).getAllByRole('link');
        expect(isbnPage).toHaveAttribute('href', getResourceRoute(ISBN_BOOK_PAGE));
        expect(isbnPage).toHaveAttribute('title', 'openlibrary.org · Shared on Pubky');
        expect(isbnOut).toHaveAttribute('href', ISBN_BOOK_PAGE);
        expect(within(rows()[1]).getByTestId('resource-source-favicon')).toHaveAttribute(
          'src',
          expect.stringMatching(/\/api\/favicon\?host=openlibrary\.org$/),
        );
      });

      it('shows the counts of the link its row opens', () => {
        mockRowCounts.mockImplementation((uri) =>
          uri === GBIF_LION_PAGE ? { tags: 3, isTagsAtReadLimit: false, replies: 0, posts: 0 } : null,
        );
        render(<ResourceAlsoOnList card={{ ...CARD, also_on: [GBIF_LION] }} />);

        expect(mockRowCounts.mock.calls.map(([uri]) => uri)).toEqual([GBIF_LION_PAGE]);
        expect(within(rows()[0]).getByTestId('resource-also-on-list-row-counts-tags')).toHaveTextContent('3');
      });

      it('keeps its id, with no ↗, only when no web link was written for it', () => {
        render(<ResourceAlsoOnList card={{ ...CARD, also_on: [{ ...GBIF_LION, refs: [GBIF_LION.uri] }] }} />);

        expect(rowNames()).toEqual(['GBIF species/5219404']);
        const links = within(rows()[0]).getAllByRole('link');
        expect(links).toHaveLength(1);
        expect(links[0]).toHaveAttribute('href', getResourceRoute(GBIF_LION.uri));
        expect(within(rows()[0]).queryByTestId('resource-source-favicon')).not.toBeInTheDocument();
      });

      it('is a group member’s row too, by the links people wrote for that member', () => {
        const gbif: TPinakesCard = { ...member('r2', 'GBIF', GBIF_LION.uri), refs: [GBIF_LION.uri, GBIF_LION_PAGE] };
        mockGroup.mockReturnValue({
          data: groupOf([member(CARD.id, 'YouTube', CARD.uri), gbif]),
          isLoading: false,
          isError: false,
        });
        render(<ResourceAlsoOnList card={{ ...CARD, group: { id: GROUP_ID, size: 2 } }} />);

        expect(rowNames()).toEqual(['GBIF']);
        const [page, out] = within(rows()[0]).getAllByRole('link');
        expect(page).toHaveAttribute('href', getResourceRoute(GBIF_LION_PAGE));
        expect(out).toHaveAttribute('href', GBIF_LION_PAGE);
      });

      it('opens an edition by the web link written for it', () => {
        const english = {
          uri: 'wikipedia:en/Lion',
          site: 'Wikipedia (en)',
          refs: ['https://en.wikipedia.org/wiki/Lion'],
        };
        const german = { uri: 'https://de.wikipedia.org/wiki/L%C3%B6we', site: 'Wikipedia (de)' };
        render(<ResourceAlsoOnList card={{ ...CARD, also_on: [german, english] }} />);

        expect(rows()).toHaveLength(1);
        const [wikipedia, out] = within(rows()[0]).getAllByRole('link');
        expect(wikipedia).toHaveAccessibleName('Wikipedia (en)');
        expect(wikipedia).toHaveAttribute('href', getResourceRoute(english.refs[0]));
        expect(out).toHaveAttribute('href', english.refs[0]);
        expect(mockRowCounts).toHaveBeenLastCalledWith(english.refs[0]);
      });
    });

    it('puts each link’s own counts under its row, asked by the link the row opens', () => {
      const spotify = on('Spotify');
      mockRowCounts.mockImplementation((uri) =>
        uri === spotify.uri ? { tags: 2, isTagsAtReadLimit: false, replies: 0, posts: 1 } : null,
      );
      render(<ResourceAlsoOnList card={{ ...CARD, also_on: [on('Deezer'), spotify] }} />);

      expect(mockRowCounts.mock.calls.map(([uri]) => uri)).toEqual(
        expect.arrayContaining([on('Deezer').uri, spotify.uri]),
      );
      expect(within(rows()[0]).queryByTestId('resource-also-on-list-row-counts')).not.toBeInTheDocument();
      expect(within(rows()[1]).getByTestId('resource-also-on-list-row-counts-tags')).toHaveTextContent('2');
      expect(within(rows()[1]).getByTestId('resource-also-on-list-row-counts-posts')).toHaveTextContent('1');
    });
  });

  describe('a qualifier', () => {
    it('says a known one in the interface language under the name and in the tooltip, the service as named', () => {
      switchTestTranslationsToSpanish();
      render(<ResourceAlsoOnList card={{ ...CARD, also_on: natureArticleFixture.also_on }} />);

      const arxiv = within(rows()[2]).getAllByRole('link')[0];
      expect(arxiv).toHaveAccessibleName('arXiv Enviado');
      expect(within(arxiv).getByText('Enviado')).toBeVisible();
      expect(arxiv).toHaveAttribute('title', 'arXiv · Enviado · Encontrado a través de unpaywall');
      const pmc = within(rows()[5]).getAllByRole('link')[0];
      expect(pmc).toHaveAccessibleName('PubMed Central Aceptado');
      expect(pmc).toHaveAttribute('title', 'PubMed Central · Aceptado · Encontrado a través de unpaywall');
    });

    it('shows an unknown one as written', () => {
      switchTestTranslationsToSpanish();
      render(<ResourceAlsoOnList card={{ ...CARD, also_on: [on('Zenodo', { kind: 'preprint' })] }} />);

      expect(within(rows()[0]).getAllByRole('link')[0]).toHaveAccessibleName('Zenodo Preprint');
    });
  });

  describe('exact before maybe', () => {
    it('lists a match by metadata after every exact link, its note in its name and tooltip only', () => {
      const also_on = [maybe('Apple Music'), on('Spotify'), maybe('Qobuz'), on('Deezer')];
      render(<ResourceAlsoOnList card={{ ...CARD, also_on }} />);

      expect(rowNames()).toEqual([
        'Spotify',
        'Deezer',
        `Apple Music ${MAYBE_ALSO_ON_NOTE}`,
        `Qobuz ${MAYBE_ALSO_ON_NOTE}`,
      ]);
      const [match] = within(rows()[2]).getAllByRole('link');
      expect(match).toHaveAccessibleName(`Apple Music ${MAYBE_ALSO_ON_NOTE}`);
      expect(within(match).getByText(MAYBE_ALSO_ON_NOTE)).toHaveClass('sr-only');
      expect(match).toHaveAttribute('title', `Apple Music · ${MAYBE_ALSO_ON_NOTE} · Found via itunes_song`);
      expect(match).toHaveAttribute('href', getResourceRoute(maybe('Apple Music').uri));
      // An exact link's row says nothing of the kind.
      expect(within(rows()[0]).getAllByRole('link')[0]).toHaveAttribute('title', 'Spotify');
    });

    it('drops a match for a service an exact link is on, Pinakes’ or a group member’s', () => {
      mockGroup.mockReturnValue({
        data: groupOf([member(CARD.id, 'YouTube', CARD.uri), member('r2', 'Apple Music')]),
        isLoading: false,
        isError: false,
      });
      const exact = { uri: 'https://spotify.example/track/exact', site: 'Spotify' };
      const also_on = [maybe('Spotify'), maybe('Apple Music'), exact];
      render(<ResourceAlsoOnList card={{ ...CARD, group: { id: GROUP_ID, size: 2 }, also_on }} />);

      expect(rowNames()).toEqual(['Spotify', 'Apple Music']);
      expect(within(rows()[0]).getAllByRole('link')[0]).toHaveAttribute('href', getResourceRoute(exact.uri));
      // The member shared on Pubky stands for Apple Music, not the match.
      expect(within(rows()[1]).getAllByRole('link')[0]).toHaveAttribute('title', 'Apple Music · Shared on Pubky');
      expect(section()).not.toHaveTextContent(MAYBE_ALSO_ON_NOTE);
    });

    it('keeps the matches behind "Show N more" in a long list', () => {
      const exact = Array.from({ length: 6 }, (_, index) => on(`Service ${index}`));
      render(<ResourceAlsoOnList card={{ ...CARD, also_on: [maybe('Apple Music'), ...exact] }} />);

      expect(rowNames()).toEqual(['Service 0', 'Service 1', 'Service 2', 'Service 3', 'Service 4']);
      fireEvent.click(toggle());
      expect(rowNames().at(-1)).toBe(`Apple Music ${MAYBE_ALSO_ON_NOTE}`);
    });
  });

  describe('the "Show N more" cap', () => {
    const services = (count: number) => Array.from({ length: count }, (_, index) => on(`Service ${index}`));

    it.each([1, 5, 6])('shows a list of %i whole, with no toggle', (count) => {
      render(<ResourceAlsoOnList card={{ ...CARD, also_on: services(count) }} />);

      expect(rows()).toHaveLength(count);
      // "Show 1 more" would take the sixth row's own place.
      expect(within(section()).queryByTestId('resource-also-on-list-toggle')).not.toBeInTheDocument();
    });

    it.each([
      [7, 'Show 2 more'],
      [12, 'Show 7 more'],
    ])('shows the first five of %i and "%s", the count naming them all', (count, label) => {
      render(<ResourceAlsoOnList card={{ ...CARD, also_on: services(count) }} />);

      expect(within(section()).getByRole('heading', { level: 2 })).toHaveTextContent(`Also on · ${count}`);
      expect(rowNames()).toEqual(['Service 0', 'Service 1', 'Service 2', 'Service 3', 'Service 4']);
      expect(toggle()).toHaveTextContent(label);
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    });

    it('shows the rest on a press and hides it again on the next', () => {
      render(<ResourceAlsoOnList card={{ ...CARD, also_on: services(8) }} />);

      fireEvent.click(toggle());
      expect(rows()).toHaveLength(8);
      expect(rowNames().slice(5)).toEqual(['Service 5', 'Service 6', 'Service 7']);
      expect(toggle()).toHaveTextContent('Show less');
      expect(toggle()).toHaveAttribute('aria-expanded', 'true');

      fireEvent.click(toggle());
      expect(rows()).toHaveLength(5);
      expect(toggle()).toHaveTextContent('Show 3 more');
    });

    it('reads no counts for the rows behind the toggle until they show', () => {
      render(<ResourceAlsoOnList card={{ ...CARD, also_on: services(8) }} />);
      const asked = () => new Set(mockRowCounts.mock.calls.map(([uri]) => uri));

      expect(asked()).toEqual(new Set(services(5).map((entry) => entry.uri)));
      fireEvent.click(toggle());
      expect(asked()).toEqual(new Set(services(8).map((entry) => entry.uri)));
    });
  });
});
