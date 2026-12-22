import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getResourceRoute } from '@/app/routes';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/atoms/DropdownMenu/DropdownMenu';
import { MENU_VARIANT } from '@/config/ui';
import { PostPreviewNavigableProvider } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import articleFixture from '@/services/pinakes/fixtures/by-uri.article.json';
import bookFixture from '@/services/pinakes/fixtures/by-uri.book.json';
import natureArticleFixture from '@/services/pinakes/fixtures/by-uri.nature-article.json';
import placeFixture from '@/services/pinakes/fixtures/by-uri.place.json';
import unreachableFixture from '@/services/pinakes/fixtures/by-uri.unreachable.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesAlsoOn, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { defaultMediaPreferences } from '@/stores/settings/settings.types';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import { ResourceAlsoOn } from './ResourceAlsoOn';
import { dedupeAlsoOn, pickAlsoOn } from './ResourceAlsoOn.utils';

const VIDEO: TPinakesResourceDetail = videoFixture;

/** The lion's GBIF entry on its Wikipedia page: an identifier, with the web link people wrote for it. */
const GBIF_LION_PAGE = 'https://www.gbif.org/species/5219404';
const GBIF_LION: TPinakesAlsoOn = { uri: 'gbif:species/5219404', refs: [GBIF_LION_PAGE], site: 'GBIF' };
/** The book of `by-uri.book.json` as an entry: an ISBN Pinakes names no site for, written as its Open Library page too. */
const ISBN_BOOK_PAGE = 'https://openlibrary.org/isbn/9780140328721';
const ISBN_BOOK: TPinakesAlsoOn = {
  id: bookFixture.id,
  uri: bookFixture.uri,
  site: bookFixture.site,
  refs: [...bookFixture.refs, ISBN_BOOK_PAGE],
};

const rows = () => screen.getAllByTestId('resource-also-on-row');

/**
 * The section as the ⋯ dropdown renders it: inside an open menu, which a followed link closes. The
 * entries come one per service, as the card passes them (`pickAlsoOn`).
 */
function renderAlsoOn(alsoOn: TPinakesAlsoOn[]) {
  render(
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger>More options</DropdownMenuTrigger>
      <DropdownMenuContent data-testid="more-menu">
        <ResourceAlsoOn alsoOn={dedupeAlsoOn(alsoOn)} variant={MENU_VARIANT.DROPDOWN} closeMenu={() => {}} />
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  return screen.getByTestId('more-menu');
}

/** The section as the ⋯ bottom sheet renders it on a phone. */
function renderSheet(alsoOn: TPinakesAlsoOn[]) {
  const closeMenu = vi.fn();
  render(<ResourceAlsoOn alsoOn={dedupeAlsoOn(alsoOn)} variant={MENU_VARIANT.SHEET} closeMenu={closeMenu} />);
  return { closeMenu };
}

describe('ResourceAlsoOn', () => {
  it('is a section of the menu after a separator: a plain "Also on" label naming one row per service', () => {
    const menu = renderAlsoOn(VIDEO.also_on);

    expect(within(menu).getByRole('separator')).toBeInTheDocument();
    expect(within(menu).getByText('Also on')).toBeInTheDocument();
    const group = within(menu).getByRole('group', { name: 'Also on' });
    // Apple Music and Spotify are listed twice: one row each, the first entry.
    expect(
      within(group)
        .getAllByTestId('resource-also-on-row')
        .map((row) => row.textContent),
    ).toEqual(['TIDAL', 'Apple Music', 'YouTube', 'MusicBrainz', 'Deezer', 'Spotify']);
    expect(screen.getByRole('menuitem', { name: 'Spotify' })).toHaveAttribute(
      'href',
      getResourceRoute(VIDEO.also_on[6].uri),
    );
  });

  describe('a match by metadata', () => {
    const DEEZER_MAYBE: TPinakesAlsoOn = {
      uri: 'https://www.deezer.com/track/67238735',
      site: 'Deezer',
      derived: true,
      via: 'youtube_match',
      kind: 'maybe',
    };
    const ALSO_ON: TPinakesAlsoOn[] = [
      DEEZER_MAYBE,
      { uri: 'https://open.spotify.com/track/1', site: 'Spotify', derived: true, via: 'musicbrainz' },
      { id: 't', uri: 'https://tidal.com/track/1', site: 'TIDAL' },
    ];
    const picked = () => pickAlsoOn(ALSO_ON, { site: 'YouTube', uris: [] });

    it('is listed after the exact links with no label, its note in its hover text and name only', () => {
      const menu = renderAlsoOn(picked());

      expect(rows().map((row) => row.textContent)).toEqual(['Spotify', 'TIDAL', 'Deezer']);
      expect(within(menu).getByRole('group', { name: 'Also on' }).textContent).not.toMatch(/maybe|matched/i);
      const deezer = screen.getByRole('menuitem', {
        name: 'Deezer, Matched by title and length · found via youtube_match',
      });
      expect(deezer).toBe(rows()[2]);
      expect(deezer).toHaveAttribute('title', 'Matched by title and length');
      expect(deezer).toHaveAttribute('href', getResourceRoute(DEEZER_MAYBE.uri));
    });

    it('leaves the exact links’ rows as they were: no hover text, named by their own note', () => {
      renderAlsoOn(picked());

      const [spotify, tidal] = rows();
      expect(spotify).toHaveAccessibleName('Spotify, Found via musicbrainz');
      expect(tidal).toHaveAccessibleName('TIDAL');
      expect(spotify).not.toHaveAttribute('title');
      expect(tidal).not.toHaveAttribute('title');
    });

    it('shows no label in the bottom sheet either, its note in its hover text and name', () => {
      renderSheet(picked());

      expect(rows().map((row) => row.textContent)).toEqual(['Spotify', 'TIDAL', 'Deezer']);
      expect(screen.getByTestId('resource-also-on').textContent).not.toMatch(/maybe|matched/i);
      const deezer = rows()[2];
      expect(deezer).toHaveAccessibleName('Deezer, Matched by title and length · found via youtube_match');
      expect(deezer).toHaveAttribute('title', 'Matched by title and length');
      expect(deezer).toHaveAttribute('href', getResourceRoute(DEEZER_MAYBE.uri));
    });
  });

  it('gives no row of a card with exact links only a hover text', () => {
    renderAlsoOn(VIDEO.also_on);

    for (const row of rows()) expect(row).not.toHaveAttribute('title');
  });

  it('opens every entry’s page on Pubky in the same tab, with its site’s favicon', () => {
    renderAlsoOn(VIDEO.also_on);

    const tidal = screen.getByRole('menuitem', { name: 'TIDAL' });
    expect(tidal.tagName).toBe('A');
    expect(tidal).toHaveAttribute('href', getResourceRoute('https://tidal.com/track/490851477'));
    expect(tidal).not.toHaveAttribute('target');
    expect(within(tidal).getByTestId('resource-source-favicon')).toHaveAttribute(
      'src',
      expect.stringMatching(/\/api\/favicon\?host=tidal\.com$/),
    );
  });

  // The composer's preview and the Reply and Repost dialogs: a row must not leave the post being written
  describe('in a post being written', () => {
    const WIKIPEDIA_AND_MORE: TPinakesAlsoOn[] = [
      ...VIDEO.also_on,
      ...placeFixture.also_on,
      { uri: 'pubky://o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo/pub/pubky.app/profile.json' },
    ];

    afterEach(() => {
      useSettingsStore.setState({ media: defaultMediaPreferences });
    });

    it.each([MENU_VARIANT.DROPDOWN, MENU_VARIANT.SHEET])('opens every row in a new tab from the %s', (variant) => {
      useSettingsStore.setState({ media: { ...defaultMediaPreferences, languages: ['de', 'en'] } });
      const section = (
        <ResourceAlsoOn alsoOn={dedupeAlsoOn(WIKIPEDIA_AND_MORE)} variant={variant} closeMenu={vi.fn()} />
      );
      render(
        <PostPreviewNavigableProvider navigable={false}>
          {variant === MENU_VARIANT.SHEET ? (
            section
          ) : (
            <DropdownMenu defaultOpen>
              <DropdownMenuTrigger>More options</DropdownMenuTrigger>
              <DropdownMenuContent>{section}</DropdownMenuContent>
            </DropdownMenu>
          )}
        </PostPreviewNavigableProvider>,
      );

      expect(rows().length).toBeGreaterThan(6);
      const expectNewTabs = () => {
        for (const row of rows()) {
          expect(row.tagName).toBe('A');
          expect(row.getAttribute('href')).toMatch(/^\//);
          expect(row).toHaveAttribute('target', '_blank');
          expect(row).toHaveAttribute('rel', 'noopener noreferrer');
        }
      };
      expect(rows().map((row) => row.textContent)).toContain('Wikipedia (de)');
      expectNewTabs();

      // The row of several languages, on the edition picked there
      fireEvent.click(
        screen.getByRole(variant === MENU_VARIANT.SHEET ? 'button' : 'menuitem', { name: 'Change Wikipedia language' }),
      );
      fireEvent.click(screen.getByText('English (en)'));
      expect(rows().map((row) => row.getAttribute('href'))).toContain(
        getResourceRoute('https://en.wikipedia.org/wiki/Berlin'),
      );
      expectNewTabs();
    });
  });

  it('shows a globe for a favicon that fails to load, keeping the name', () => {
    renderAlsoOn(VIDEO.also_on);

    const tidal = screen.getByRole('menuitem', { name: 'TIDAL' });
    fireEvent.error(within(tidal).getByTestId('resource-source-favicon'));

    expect(within(tidal).queryByTestId('resource-source-favicon')).not.toBeInTheDocument();
    expect(tidal.querySelector('svg')).toHaveClass('lucide-globe');
    expect(tidal).toHaveTextContent('TIDAL');
  });

  it('names the source a derived link was found through in its accessible name only', () => {
    renderAlsoOn(articleFixture.also_on);

    const britannica = screen.getByRole('menuitem', { name: 'Britannica, Found via wikidata' });
    expect(britannica).toHaveAttribute('href', getResourceRoute('https://www.britannica.com/topic/Bitcoin'));
    expect(britannica.textContent).toBe('Britannica');
    // Every row was found via Wikidata; the Wikipedias are one row.
    expect(rows()).toHaveLength(3);
    for (const row of rows()) {
      expect(row).toHaveAccessibleName(/, Found via wikidata$/);
      expect(row.textContent).not.toMatch(/found via/i);
    }
  });

  it('names an archived copy with its capture date', () => {
    renderAlsoOn(unreachableFixture.also_on);

    const archived = screen.getByRole('menuitem', { name: /^Wayback Machine, Archived .*2018 · found via wayback$/ });
    expect(archived).toHaveAttribute('href', getResourceRoute(unreachableFixture.also_on[0].uri));
    expect(archived.textContent).toBe('Wayback Machine');
  });

  it('opens the page of a URI that is not a web link too, shown with its identifier icon', () => {
    renderAlsoOn([{ uri: 'isbn:9780140328721' }, { uri: 'javascript:alert(1)', site: 'Script' }]);

    const [isbn, script] = rows();
    expect(isbn).toHaveAttribute('href', getResourceRoute('isbn:9780140328721'));
    // Never the URI itself: the page shows it as text.
    expect(script).toHaveAttribute('href', getResourceRoute('javascript:alert(1)'));
    for (const row of [isbn, script]) {
      expect(row.querySelector('[data-testid="resource-source-favicon"]')).toBeNull();
    }
    expect(isbn).toHaveTextContent('9780140328721');
    expect(isbn.querySelector('svg')).toHaveClass('lucide-book-open');
    expect(script).toHaveTextContent('Script');
  });

  it('lists another Pubky app’s object as text: it has no external resource page', () => {
    const uri = 'pubky://o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo/pub/loopky/decks/a/manifest.json';
    renderAlsoOn([{ uri, site: 'Loopky' }]);

    const [row] = rows();
    expect(row.querySelector('a')).toBeNull();
    expect(row).toHaveAttribute('aria-disabled', 'true');
  });

  it('opens a pubky.app post on its own page, never as an external resource', () => {
    const uri = 'pubky://o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo/pub/pubky.app/posts/0034A0X7NJ52G';
    renderAlsoOn([{ uri, site: 'Pubky' }]);

    const [row] = rows();
    expect(row).toHaveAttribute('href', '/post/o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo/0034A0X7NJ52G');
  });

  it('shows the identifier of a non-web entry named by its service', () => {
    renderAlsoOn(natureArticleFixture.also_on);

    const doi = rows()[0];
    expect(doi).toHaveAttribute('href', getResourceRoute(natureArticleFixture.also_on[0].uri));
    expect(doi.textContent).toBe('DOI 10.1038/nature12373');
    expect(doi.querySelector('svg')).toHaveClass('lucide-file-text');
  });

  it('says a known qualifier in the interface language in its accessible name, the service as named', () => {
    switchTestTranslationsToSpanish();
    renderAlsoOn(natureArticleFixture.also_on);

    expect(screen.getByRole('menuitem', { name: 'arXiv, Enviado · encontrado a través de unpaywall' })).toBe(rows()[2]);
    expect(rows()[2].textContent).toBe('arXiv');
    expect(rows()[5]).toHaveAccessibleName('PubMed Central, Aceptado · encontrado a través de unpaywall');
  });

  describe('an identifier people wrote a web link for', () => {
    it('is that link’s row: the service’s name and icon, that link’s page on Pubky, never the raw id', () => {
      renderAlsoOn([GBIF_LION, ISBN_BOOK]);

      const [gbif, isbn] = rows();
      expect(gbif).toBe(screen.getByRole('menuitem', { name: 'GBIF' }));
      expect(gbif.textContent).toBe('GBIF');
      expect(gbif).toHaveAttribute('href', getResourceRoute(GBIF_LION_PAGE));
      expect(within(gbif).getByTestId('resource-source-favicon')).toHaveAttribute(
        'src',
        expect.stringMatching(/\/api\/favicon\?host=www\.gbif\.org$/),
      );
      // No site from Pinakes: the host of the link written for the ISBN, with that host's icon.
      expect(isbn.textContent).toBe('openlibrary.org');
      expect(isbn).toHaveAttribute('href', getResourceRoute(ISBN_BOOK_PAGE));
      expect(within(isbn).getByTestId('resource-source-favicon')).toHaveAttribute(
        'src',
        expect.stringMatching(/\/api\/favicon\?host=openlibrary\.org$/),
      );
      for (const row of rows()) expect(row.textContent).not.toMatch(/5219404|9780140328721/);
    });

    it('says how it was found in its accessible name, as a web link’s row does', () => {
      renderAlsoOn([{ ...GBIF_LION, derived: true, via: 'wikidata' }]);

      expect(rows()[0]).toHaveAccessibleName('GBIF, Found via wikidata');
      expect(rows()[0].textContent).toBe('GBIF');
    });

    it('shows its id only when no web link was written for it', () => {
      renderAlsoOn([{ ...GBIF_LION, refs: [GBIF_LION.uri] }]);

      const [gbif] = rows();
      expect(gbif.textContent).toBe('GBIF species/5219404');
      expect(gbif).toHaveAttribute('href', getResourceRoute(GBIF_LION.uri));
      expect(within(gbif).queryByTestId('resource-source-favicon')).not.toBeInTheDocument();
      expect(gbif.querySelector('svg')).toHaveClass('lucide-link-2');
    });

    it('is that link’s row in the bottom sheet too', () => {
      const { closeMenu } = renderSheet([GBIF_LION, ISBN_BOOK]);

      const [gbif, isbn] = rows();
      expect(gbif.tagName).toBe('A');
      expect(gbif.textContent).toBe('GBIF');
      expect(gbif).toHaveAttribute('href', getResourceRoute(GBIF_LION_PAGE));
      expect(within(gbif).getByTestId('resource-source-favicon')).toBeInTheDocument();
      expect(isbn.textContent).toBe('openlibrary.org');
      expect(isbn).toHaveAttribute('href', getResourceRoute(ISBN_BOOK_PAGE));

      fireEvent.click(gbif);

      expect(closeMenu).toHaveBeenCalledTimes(1);
    });
  });

  describe('a service in several languages', () => {
    const wikipedia = () => screen.getByRole('menuitem', { name: /^Wikipedia / });
    const languagesTrigger = () => screen.getByRole('menuitem', { name: 'Change Wikipedia language' });

    // A viewer whose languages no edition has (Danish): English shows, every edition is a choice.
    beforeEach(() => {
      vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['da']);
    });

    afterEach(() => {
      vi.restoreAllMocks();
      useSettingsStore.setState({ media: defaultMediaPreferences });
    });

    it('is one Wikipedia row, named after the edition it links to', () => {
      const menu = renderAlsoOn(placeFixture.also_on);

      expect(rows().map((row) => row.textContent)).toEqual([
        'Apple Maps',
        'Google Maps',
        'Official website',
        'Tripadvisor',
        'Wikidata',
        'Wikipedia (en)',
      ]);
      expect(within(menu).getAllByText(/^Wikipedia \(/)).toHaveLength(1);
    });

    it('links to the edition in the browser’s language by default', () => {
      vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['de-CH', 'de', 'en']);
      renderAlsoOn(placeFixture.also_on);

      expect(wikipedia()).toHaveAccessibleName('Wikipedia (de), Found via wikidata');
      expect(wikipedia()).toHaveAttribute('href', getResourceRoute('https://de.wikipedia.org/wiki/Berlin'));
      expect(wikipedia()).not.toHaveAttribute('target');
    });

    it('shows the viewer’s one language the service has, with no switcher', () => {
      vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['en-US', 'en']);
      renderAlsoOn(placeFixture.also_on);

      expect(wikipedia()).toHaveAccessibleName('Wikipedia (en), Found via wikidata');
      expect(screen.queryByRole('menuitem', { name: 'Change Wikipedia language' })).not.toBeInTheDocument();
    });

    it('takes the Wikipedia languages of Links and Media over the browser’s', () => {
      vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['en-US', 'en']);
      useSettingsStore.setState({ media: { ...defaultMediaPreferences, languages: ['da', 'de'] } });
      renderAlsoOn(placeFixture.also_on);

      expect(wikipedia()).toHaveAttribute('href', getResourceRoute('https://de.wikipedia.org/wiki/Berlin'));
      expect(screen.queryByRole('menuitem', { name: 'Change Wikipedia language' })).not.toBeInTheDocument();
    });

    it('lists only the viewer’s languages the service has, in the viewer’s order', () => {
      useSettingsStore.setState({ media: { ...defaultMediaPreferences, languages: ['fr', 'sk', 'de'] } });
      renderAlsoOn(placeFixture.also_on);

      expect(wikipedia()).toHaveAttribute('href', getResourceRoute('https://fr.wikipedia.org/wiki/Berlin'));
      fireEvent.click(languagesTrigger());
      const list = screen.getByRole('group', { name: 'Wikipedia language' });
      expect(
        within(list)
          .getAllByRole('menuitemradio')
          .map((item) => item.textContent),
      ).toEqual(['Français (fr)', 'Deutsch (de)']);

      fireEvent.click(within(list).getByRole('menuitemradio', { name: 'Deutsch (de)' }));
      expect(wikipedia()).toHaveAttribute('href', getResourceRoute('https://de.wikipedia.org/wiki/Berlin'));
    });

    it('unfolds the languages in the menu as radio items named in their own language', () => {
      renderAlsoOn(placeFixture.also_on);

      expect(languagesTrigger()).toHaveAttribute('role', 'menuitem');
      expect(languagesTrigger()).toHaveAccessibleName('Change Wikipedia language');
      expect(languagesTrigger()).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('group', { name: 'Wikipedia language' })).not.toBeInTheDocument();

      fireEvent.click(languagesTrigger());

      expect(screen.getByTestId('more-menu')).toBeInTheDocument();
      expect(languagesTrigger()).toHaveAttribute('aria-expanded', 'true');
      const list = screen.getByRole('group', { name: 'Wikipedia language' });
      expect(languagesTrigger()).toHaveAttribute('aria-controls', list.id);
      const options = within(list).getAllByRole('menuitemradio');
      expect(options).toHaveLength(27);
      expect(within(list).getByRole('menuitemradio', { name: 'English (en)' })).toHaveAttribute('aria-checked', 'true');
      expect(within(list).getByRole('menuitemradio', { name: 'Deutsch (de)' })).toHaveAttribute(
        'aria-checked',
        'false',
      );
      expect(within(list).getByText('Deutsch (de)')).toHaveAttribute('lang', 'de');
      // A list that scrolls on its own, so the rest of the menu stays in reach.
      expect(list).toHaveClass('overflow-y-auto');
    });

    it('changes where the row links when a language is picked, without opening anything', () => {
      renderAlsoOn(placeFixture.also_on);
      fireEvent.click(languagesTrigger());

      const french = screen.getByRole('menuitemradio', { name: 'Français (fr)' });
      expect(french.tagName).not.toBe('A');
      expect(french.querySelector('a')).toBeNull();
      fireEvent.click(french);

      // The menu stays open, the list folds back onto its toggle, and the row now leads to French.
      expect(screen.getByTestId('more-menu')).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Wikipedia language' })).not.toBeInTheDocument();
      expect(languagesTrigger()).toHaveAttribute('aria-expanded', 'false');
      expect(languagesTrigger()).toHaveFocus();
      expect(wikipedia()).toHaveAttribute('href', getResourceRoute('https://fr.wikipedia.org/wiki/Berlin'));
      expect(wikipedia()).toHaveAccessibleName('Wikipedia (fr), Found via wikidata');
    });

    it('works from the keyboard: Enter unfolds the list and picks a language', () => {
      renderAlsoOn(placeFixture.also_on);

      act(() => languagesTrigger().focus());
      fireEvent.keyDown(languagesTrigger(), { key: 'Enter' });
      const polish = screen.getByRole('menuitemradio', { name: 'Polski (pl)' });
      act(() => polish.focus());
      fireEvent.keyDown(polish, { key: 'Enter' });

      expect(languagesTrigger()).toHaveFocus();
      expect(wikipedia()).toHaveAttribute('href', getResourceRoute('https://pl.wikipedia.org/wiki/Berlin'));
    });

    it('opens the list on the checked language, focused and scrolled into the menu’s view', () => {
      const scrollIntoView = vi.fn();
      Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
      try {
        renderAlsoOn(placeFixture.also_on);
        fireEvent.click(languagesTrigger());

        const english = screen.getByRole('menuitemradio', { name: 'English (en)' });
        expect(english).toHaveFocus();
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView.mock.contexts[0]).toBe(english);
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      } finally {
        delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      }
    });

    it('gives each service its own row and switcher, named after it', () => {
      const voyage = (lang: string) => ({
        uri: `https://${lang}.wikivoyage.org/wiki/Berlin`,
        site: `Wikivoyage (${lang})`,
      });
      renderAlsoOn([...placeFixture.also_on.slice(5, 8), voyage('de'), voyage('qqq')]);

      expect(rows()).toHaveLength(2);
      expect(screen.getByRole('menuitem', { name: /^Wikivoyage / })).toHaveAttribute(
        'href',
        getResourceRoute('https://de.wikivoyage.org/wiki/Berlin'),
      );
      fireEvent.click(screen.getByRole('menuitem', { name: 'Change Wikivoyage language' }));

      const list = screen.getByRole('group', { name: 'Wikivoyage language' });
      // A code the runtime cannot name is listed as the code.
      expect(
        within(list)
          .getAllByRole('menuitemradio')
          .map((item) => item.textContent),
      ).toEqual(['Deutsch (de)', 'qqq']);
      expect(screen.getByRole('menuitem', { name: 'Change Wikipedia language' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
    });
  });

  describe('in the bottom sheet on a phone', () => {
    const BOOK: TPinakesResourceDetail = bookFixture;

    // A viewer whose languages no edition has (Danish): English shows, every edition is a choice.
    beforeEach(() => {
      vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['da']);
    });

    afterEach(() => {
      vi.restoreAllMocks();
      useSettingsStore.setState({ media: defaultMediaPreferences });
    });

    it('is a group named "Also on", with plain links that close the sheet once followed', () => {
      const { closeMenu } = renderSheet(BOOK.also_on);

      const group = screen.getByRole('group', { name: 'Also on' });
      expect(within(group).queryByRole('menuitem')).not.toBeInTheDocument();
      // Open Library and Goodreads are listed twice: one row each.
      expect(
        within(group)
          .getAllByTestId('resource-also-on-row')
          .map((row) => row.textContent),
      ).toEqual(['Open Library', 'Amazon', 'Goodreads', 'Internet Archive', 'LibraryThing']);
      const amazon = within(group).getByRole('link', { name: 'Amazon, Found via isbn' });
      expect(amazon).toHaveAttribute('href', getResourceRoute('https://www.amazon.com/dp/0140328726'));
      expect(amazon).not.toHaveAttribute('target');
      expect(within(amazon).getByTestId('resource-source-favicon')).toBeInTheDocument();

      fireEvent.click(amazon);

      expect(closeMenu).toHaveBeenCalledTimes(1);
    });

    it('opens the page of a URI that is not a web link too', () => {
      renderSheet([{ uri: 'isbn:9780140328721' }]);

      const [isbn] = rows();
      expect(isbn).toHaveAttribute('href', getResourceRoute('isbn:9780140328721'));
      expect(isbn).toHaveTextContent('9780140328721');
    });

    it('lists another Pubky app’s object as plain text', () => {
      renderSheet([
        { uri: 'pubky://o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo/pub/loopky/decks/a/manifest.json' },
      ]);

      const [row] = rows();
      expect(row.tagName).not.toBe('A');
      expect(row.querySelector('a')).toBeNull();
    });

    it('opens a pubky.app profile on its own page', () => {
      renderSheet([{ uri: 'pubky://o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo/pub/pubky.app/profile.json' }]);

      const [row] = rows();
      expect(row).toHaveAttribute('href', '/profile/o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo');
    });

    it('unfolds the languages by touch as a radio group and picks one without closing the sheet', () => {
      const { closeMenu } = renderSheet(placeFixture.also_on);
      const toggle = screen.getByRole('button', { name: 'Change Wikipedia language' });
      const wikipedia = () => screen.getByRole('link', { name: /^Wikipedia / });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');

      fireEvent.click(toggle);

      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      const list = screen.getByRole('radiogroup', { name: 'Wikipedia language' });
      expect(toggle).toHaveAttribute('aria-controls', list.id);
      expect(list).toHaveClass('overflow-y-auto');
      expect(within(list).getAllByRole('radio')).toHaveLength(27);
      const english = within(list).getByRole('radio', { name: 'English (en)' });
      expect(english).toHaveAttribute('aria-checked', 'true');
      expect(english).toHaveFocus();
      expect(within(list).getByText('Deutsch (de)')).toHaveAttribute('lang', 'de');

      fireEvent.click(within(list).getByRole('radio', { name: 'Français (fr)' }));

      expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(toggle).toHaveFocus();
      expect(wikipedia()).toHaveAttribute('href', getResourceRoute('https://fr.wikipedia.org/wiki/Berlin'));
      expect(closeMenu).not.toHaveBeenCalled();
    });

    it('shows the viewer’s one language with no toggle, and only the viewer’s languages with several', () => {
      useSettingsStore.setState({ media: { ...defaultMediaPreferences, languages: ['de'] } });
      const first = render(
        <ResourceAlsoOn alsoOn={dedupeAlsoOn(placeFixture.also_on)} variant={MENU_VARIANT.SHEET} closeMenu={vi.fn()} />,
      );
      expect(screen.getByRole('link', { name: /^Wikipedia / })).toHaveAttribute(
        'href',
        getResourceRoute('https://de.wikipedia.org/wiki/Berlin'),
      );
      expect(screen.queryByRole('button', { name: 'Change Wikipedia language' })).not.toBeInTheDocument();
      first.unmount();

      useSettingsStore.setState({ media: { ...defaultMediaPreferences, languages: ['de', 'it'] } });
      renderSheet(placeFixture.also_on);
      fireEvent.click(screen.getByRole('button', { name: 'Change Wikipedia language' }));
      expect(
        within(screen.getByRole('radiogroup', { name: 'Wikipedia language' }))
          .getAllByRole('radio')
          .map((radio) => radio.textContent),
      ).toEqual(['Deutsch (de)', 'Italiano (it)']);
    });

    it('makes the languages one Tab stop that the arrow keys move through without picking', () => {
      renderSheet(placeFixture.also_on);
      fireEvent.click(screen.getByRole('button', { name: 'Change Wikipedia language' }));
      const list = screen.getByRole('radiogroup', { name: 'Wikipedia language' });
      const radios = within(list).getAllByRole('radio');
      const english = within(list).getByRole('radio', { name: 'English (en)' });
      const index = radios.indexOf(english);

      expect(radios.filter((radio) => radio.tabIndex === 0)).toEqual([english]);

      fireEvent.keyDown(english, { key: 'ArrowDown' });
      expect(radios[index + 1]).toHaveFocus();
      fireEvent.keyDown(radios[index + 1], { key: 'ArrowUp' });
      expect(english).toHaveFocus();
      fireEvent.keyDown(english, { key: 'End' });
      expect(radios[radios.length - 1]).toHaveFocus();
      fireEvent.keyDown(radios[radios.length - 1], { key: 'ArrowDown' });
      expect(radios[0]).toHaveFocus();

      // Moving focus picks nothing: the list stays open on English.
      expect(screen.getByRole('radiogroup')).toBe(list);
      expect(english).toHaveAttribute('aria-checked', 'true');
    });
  });
});
