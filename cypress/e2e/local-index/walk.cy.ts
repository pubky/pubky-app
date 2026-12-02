// registers the cy.slowDown and cy.slowDownEnd commands
import 'cypress-slow-down/commands';
import { slowCypressDown } from 'cypress-slow-down';
import { waitForServiceWorker } from '../../support/common';
import {
  expectAppWithoutNexus,
  FIRST_SYNC_TIMEOUT,
  forbidNexusRequests,
  type LocalNetwork,
  logPhase,
  NETWORK_TAG,
  NETWORK_TEXTS,
  seedLocalNetwork,
  signInToLocalIndex,
} from '../../support/local-index';

// Every screen settles within this: a skeleton or spinner still showing after it never ends
const SETTLE_TIMEOUT = { timeout: 30_000 };
// What a screen shows when a read failed rather than answered, or names the machinery behind it
const FAILURE_TEXT = /Error:|cannot answer this read|Failed to load|Something went wrong|global index|Try again/;
const MACHINERY_TEXT = /\b(indexer|nexus|global index|crawl\w*)\b/i;
// The words of what works, a note or a gate never name the machinery, the Network page's own words included
const NOTE_MACHINERY_TEXT = /\b(indexer|index|nexus|global|hops?|crawl\w*|scope|sync\w*)\b/i;

const DESKTOP = { name: 'desktop', width: 1280, height: 900 } as const;
const VIEWPORTS = [
  DESKTOP,
  { name: 'wide', width: 1920, height: 1080 },
  { name: 'phone', width: 380, height: 844 },
] as const;

/** A screenshot of the viewport at each width, after `show` brings the subject into view. */
const shootAll = (name: string, show: () => void) => {
  VIEWPORTS.forEach(({ name: viewport, width, height }) => {
    cy.viewport(width, height);
    cy.wait(300);
    show();
    cy.screenshot(`walk-${name}-${viewport}`, { capture: 'viewport' });
  });
  cy.viewport(DESKTOP.width, DESKTOP.height);
};

/** The shared note of a feature, as shown now. */
const note = (capability: string) =>
  cy.get(`[data-testid="capability-note"][data-capability="${capability}"]`, SETTLE_TIMEOUT).filter(':visible');

const showNote = (capability: string) => () => note(capability).scrollIntoView({ offset: { top: -300, left: 0 } });

/** Opens `path` and waits until no skeleton or spinner is left, no failure text and no red text shows. */
const walkTo = (path: string) => {
  logPhase('walking to', path);
  cy.visit(path);
  cy.get('body', SETTLE_TIMEOUT).should(($body) => {
    expect($body.find('[data-slot="skeleton"]:visible').length, `skeletons left on ${path}`).to.equal(0);
    expect($body.find('[data-testid="spinner"]:visible').length, `spinners left on ${path}`).to.equal(0);
  });
  cy.get('main, body')
    .first()
    .then(($main) => {
      // What a person reads: the inline config script is text of the body too
      const text = $main[0].innerText;
      expect(text, `failure text on ${path}`).not.to.match(FAILURE_TEXT);
      // The Network page is the inspector: its log and figures name what they count
      if (!path.startsWith('/settings/network'))
        expect(text, `machinery named on ${path}`).not.to.match(MACHINERY_TEXT);
      const red = $main.find('.text-destructive:visible').not('button, button *, [role="button"], [role="menuitem"] *');
      expect(red.length, `red text on ${path}: ${red.text()}`).to.equal(0);
      $main.find('[data-testid="capability-note"]').each((_, element) => {
        expect(element.textContent ?? '', `note words on ${path}`).not.to.match(NOTE_MACHINERY_TEXT);
      });
    });
};

/** Fails the test on an uncaught error of the app, which the support file otherwise lets pass. */
const failOnUncaughtErrors = () => {
  const errors: string[] = [];
  beforeEach(() => {
    errors.length = 0;
    cy.on('uncaught:exception', (error) => {
      // The dev build's parse errors the support file ignores are not the app's
      if (!(error instanceof SyntaxError)) errors.push(error.message);
      return false;
    });
  });
  afterEach(() => {
    cy.then(() => {
      expect(errors, 'uncaught errors').to.deep.equal([]);
    });
  });
};

// Every route a signed-in user and a visitor can open, with the local index as the only source: each one answers
// from the network, says plainly that it shows the network's view, or is hidden. Nothing goes to Nexus.
describe('local index: every screen without Nexus', () => {
  forbidNexusRequests();
  failOnUncaughtErrors();

  let network: LocalNetwork;

  before(() => {
    slowCypressDown();
    cy.visit('/');
    expectAppWithoutNexus();
    seedLocalNetwork().then((seeded) => {
      network = seeded;
    });
    waitForServiceWorker();
  });

  it('opens every screen of a signed-in user', () => {
    signInToLocalIndex(network.viewer);
    const { alice, carol, olga, viewer, posts } = network;
    [
      '/home',
      '/hot',
      '/who-to-follow',
      '/profile',
      '/profile/posts',
      '/profile/replies',
      '/profile/followers',
      '/profile/following',
      '/profile/friends',
      '/profile/tagged',
      '/profile/tags',
      '/profile/collections',
      '/profile/unlocked',
      `/profile/${alice.id}`,
      `/profile/${carol.id}`,
      `/profile/${olga.id}`,
      `/profile/${alice.id}/followers`,
      `/post/${posts.bobNote.authorId}/${posts.bobNote.id}`,
      '/collections',
      '/collections/bookmarks',
      '/settings',
      '/settings/account',
      '/settings/appearance',
      '/settings/notifications',
      '/settings/privacy-safety',
      '/settings/muted-users',
      '/settings/help',
      '/settings/network',
    ].forEach(walkTo);

    // Notifications say once who they cannot hold
    walkTo('/profile');
    note('notifications').should('have.length', 1).and('have.attr', 'data-class', 'network');
    shootAll('notifications', showNote('notifications'));

    // A post's replies come from the network, and the page says so
    walkTo(`/post/${viewer.id}/${posts.viewerRoot.id}`);
    cy.get('[data-cy="single-post-card"]').filter(':visible').should('contain.text', NETWORK_TEXTS.viewerRoot);
    cy.contains(NETWORK_TEXTS.aliceReply).should('be.visible');
    cy.contains(NETWORK_TEXTS.olgaReply).should('not.exist');
    note('replies').should('contain.text', 'Replies from your network only.');
    shootAll('replies', showNote('replies'));

    // Followers come from the network, and the list says so
    walkTo('/profile/followers');
    note('followers').should('contain.text', 'Followers from your network only.');
    shootAll('followers', showNote('followers'));

    // Notification settings say which notifications can come
    walkTo('/settings/notifications');
    note('notifications').should('exist');
    shootAll('notification-settings', showNote('notifications'));

    // Rankings and titles say they range over the network
    walkTo('/hot');
    cy.contains('Trending in your network').should('exist');
    cy.contains('Hot in your network').should('exist');
    shootAll('hot', () => cy.window().then((win) => win.scrollTo(0, 0)));
    walkTo('/collections');
    shootAll('collections', () => cy.window().then((win) => win.scrollTo(0, 0)));
    walkTo('/who-to-follow');
    shootAll('who-to-follow', () => cy.get('[data-cy="who-to-follow-page"]').should('be.visible'));
  });

  it('says what works in this version, from every note’s link', () => {
    signInToLocalIndex(network.viewer);
    const { viewer, posts } = network;

    // Every note links to the section, which lists the four classes
    walkTo(`/post/${viewer.id}/${posts.viewerRoot.id}`);
    note('replies').find('[data-testid="capability-note-link"]').click();
    cy.location('pathname').should('eq', '/settings/network');
    cy.location('hash').should('eq', '#what-works');
    cy.get('#what-works', SETTLE_TIMEOUT).should('be.visible');
    cy.get('[data-testid="network-capability-group"]')
      .then(($groups) => [...$groups].map((group) => group.getAttribute('data-class')))
      .should('deep.equal', ['works', 'network', 'slower', 'unavailable']);
    cy.get('#what-works').should('contain.text', 'arrive once homeservers have an inbox');
    cy.get('#what-works').invoke('text').should('not.match', NOTE_MACHINERY_TEXT);
    cy.get('[data-testid="network-section-nav"] a').first().should('have.attr', 'href', '#what-works');
    shootAll('what-works', () => cy.get('#what-works').scrollIntoView({ offset: { top: -140, left: 0 } }));

    // The monitor's summary leads there too, on a desktop and on a phone, whose summary is a sheet
    shootAll('summary', () =>
      cy.get('body').then(($body) => {
        if ($body.find('[data-testid="network-summary"]:visible').length === 0) {
          cy.get('[data-testid="network-monitor"]').filter(':visible').click();
        }
        cy.get('[data-testid="network-summary-what-works"]')
          .filter(':visible')
          .should('have.attr', 'href', '/settings/network#what-works');
      }),
    );
  });

  it('disables My network with its reason while Reach reads only the people followed', () => {
    signInToLocalIndex(network.viewer);
    // My network chosen while the Reach covers it, then the Reach narrowed below it
    cy.get('[data-cy="network-reach-toggle"]').filter(':visible').click();
    cy.get('[data-cy="network-reach-toggle"]').filter(':visible').should('have.attr', 'aria-checked', 'true');
    walkTo('/settings/network');
    cy.contains('[data-testid="network-controls"] label', 'People you follow').filter(':visible').click();
    cy.get('[data-testid="network-state"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.attr', 'data-network-state')
      .and('match', /^(upToDate|partial)$/);

    // The feed says why it has nothing, the option is disabled and explained
    walkTo('/home');
    note('feed.wot').should('have.attr', 'data-class', 'unavailable').and('contain.text', 'Reach');
    cy.get('[data-cy="network-reach-toggle"]')
      .filter(':visible')
      .should('have.attr', 'aria-disabled', 'true')
      .invoke('attr', 'aria-describedby')
      .then((id) => cy.get(`#${CSS.escape(String(id))}`).should('have.attr', 'data-capability', 'feed.wot'));
    cy.get('[data-cy="tagged-as-reach-toggle"]').filter(':visible').should('have.attr', 'aria-disabled', 'true');
    // All stays, and says it ranges over the network
    cy.get('[data-cy="all-reach-toggle"]').filter(':visible').should('not.have.attr', 'aria-disabled', 'true');
    cy.get('[data-cy="all-reach-toggle"]').filter(':visible').trigger('pointermove').trigger('pointerenter');
    // A phone keeps the filters in a drawer: its feed says the reason
    shootAll('reach-gate', () => cy.window().then((win) => win.scrollTo(0, 0)));
    cy.get('[data-cy="all-reach-toggle"]').filter(':visible').click();

    walkTo('/settings/network');
    cy.contains('[data-testid="network-controls"] label', 'And the people they follow').filter(':visible').click();
  });

  it('searches the text of the posts this device holds', () => {
    // A query takes at most 30 characters: the run's id and one word name one seeded post
    const runId = NETWORK_TEXTS.aliceAfterEdit.split(' ')[1];
    signInToLocalIndex(network.viewer);
    walkTo(`/search?q=${encodeURIComponent(`${runId} after`)}`);
    note('search.posts').should('contain.text', 'Posts from your network only, newest first.');
    cy.get('[data-cy="post-search-results"]', SETTLE_TIMEOUT).should('contain.text', NETWORK_TEXTS.aliceAfterEdit);
    shootAll('search', () => cy.window().then((win) => win.scrollTo(0, 0)));
    walkTo(`/search?tags=${NETWORK_TAG}`);
    note('search.tags').should('exist');
    shootAll('search-tags', () => cy.window().then((win) => win.scrollTo(0, 0)));
    // Olga is outside the network, so her post is not on this device
    walkTo(`/search?q=${encodeURIComponent(`${runId} olga`)}`);
    cy.get('[data-cy="post-search-results"]').should('not.contain.text', NETWORK_TEXTS.olgaNote);
  });

  it('opens what a visitor can open', () => {
    const { olga, posts } = network;
    [
      `/post/${olga.id}/${posts.olgaNote.id}`,
      `/profile/${olga.id}`,
      '/home',
      '/hot',
      `/search?q=${encodeURIComponent(NETWORK_TEXTS.olgaNote)}`,
    ].forEach(walkTo);
    walkTo(`/post/${olga.id}/${posts.olgaNote.id}`);
    note('visitor.network').should('contain.text', 'Sign in to see this from your network.');
    // Settings are not open to a visitor, so the note links nowhere
    note('visitor.network').find('a').should('not.exist');
    shootAll('visitor-post', showNote('visitor.network'));

    // Rankings a visitor's device cannot hold are left out, not explained
    VIEWPORTS.forEach(({ width, height }) => {
      cy.viewport(width, height);
      walkTo('/hot');
      cy.get('[data-testid="hot-active-users"]').should('not.exist');
      cy.get('[data-testid="hot-tags-cards-section"]').should('not.exist');
      cy.get('[data-testid="active-users"]').should('not.exist');
      cy.get('[data-testid="hot-tags"]').should('not.exist');
      cy.get('[data-testid="who-to-follow"]').should('not.exist');
      cy.get('[data-testid="hot-mobile-menu"]').should('not.exist');
    });
    cy.viewport(DESKTOP.width, DESKTOP.height);
    shootAll('visitor-hot', () => cy.window().then((win) => win.scrollTo(0, 0)));

    // Search by reach needs a network: the filter is left out
    walkTo(`/search?q=${encodeURIComponent(NETWORK_TEXTS.olgaNote.split(' ')[1])}`);
    cy.get('[data-cy="filter-reach-radiogroup"]').should('not.exist');
    shootAll('visitor-search', () => cy.window().then((win) => win.scrollTo(0, 0)));
  });

  it('gives a new account an empty Home with a way forward', () => {
    cy.onboardAsNewUser(`Walk Newcomer ${Date.now()}`);
    cy.get('[data-cy="network-empty"]', FIRST_SYNC_TIMEOUT).should('be.visible');
    cy.get('[data-cy="network-empty"]').within(() => {
      cy.contains('a', 'Find people').should('have.attr', 'href', '/search');
      cy.contains('a', 'Who to follow').should('have.attr', 'href', '/who-to-follow');
    });
    shootAll('empty-home', () => cy.get('[data-cy="network-empty"]').scrollIntoView());
    walkTo('/who-to-follow');
    cy.get('[data-testid="who-to-follow-empty"]').should('contain.text', 'paste their pubky in search');
    shootAll('who-to-follow-empty', () => cy.get('[data-testid="who-to-follow-empty"]').scrollIntoView());
  });
});
