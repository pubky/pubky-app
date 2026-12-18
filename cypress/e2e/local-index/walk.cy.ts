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

/** What a tap at the centre of the link reaches is the link, not a floating button or bar over it. */
const expectLinkUncovered = (link: Cypress.Chainable<JQuery<HTMLElement>>) =>
  link.should(($link) => {
    const box = $link[0].getBoundingClientRect();
    const hit = $link[0].ownerDocument.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    expect(hit !== null && $link[0].contains(hit), `the element at the link: ${hit?.outerHTML.slice(0, 80)}`).to.equal(
      true,
    );
  });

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
      // The Network page is the inspector: its developer details name what they count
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

    // A profile's header count is its list's own length, both read from the same view once the list is whole
    ['followers', 'following', 'friends'].forEach((list) => {
      walkTo(`/profile/${list}`);
      cy.get('body', SETTLE_TIMEOUT).should(($body) => {
        const count = $body.find(`[data-cy="profile-filter-item-${list}-count"]:visible`).text();
        const items = $body.find('[data-cy="profile-connections-list"] [data-cy="user-list-item"]:visible').length;
        expect(Number(count), `${list}: header count against the list`).to.equal(items);
      });
    });
    // Someone outside the network: their own posts count, the followers this device never reads show no number
    walkTo(`/profile/${olga.id}`);
    cy.get('[data-cy="profile-filter-item-posts-count"]').filter(':visible').should('have.text', '1');
    ['followers', 'friends', 'tagged'].forEach((item) =>
      cy.get(`[data-cy="profile-filter-item-${item}-count"]`).should('not.exist'),
    );
    shootAll('profile-outside', () => cy.window().then((win) => win.scrollTo(0, 0)));
    // The viewer follows two people: Who to follow never asks them to follow someone
    walkTo('/home');
    cy.get('[data-testid="who-to-follow"]').filter(':visible').should('not.contain.text', 'Follow someone');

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
    // On a phone, nothing floats over a note's link: what a tap at its centre reaches is the link
    cy.viewport(380, 844);
    note('replies').scrollIntoView({ offset: { top: -300, left: 0 } });
    expectLinkUncovered(note('replies').find('[data-testid="capability-note-link"]'));
    cy.viewport(DESKTOP.width, DESKTOP.height);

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

  it('says what works in P2P, from every note’s link', () => {
    signInToLocalIndex(network.viewer);
    const { viewer, posts } = network;

    // Every note links to the section, which says what is ready, what ranges over the network and what is limited
    walkTo(`/post/${viewer.id}/${posts.viewerRoot.id}`);
    note('replies').find('[data-testid="capability-note-link"]').click();
    cy.location('pathname').should('eq', '/settings/network');
    cy.location('hash').should('eq', '#what-works');
    cy.get('#what-works', SETTLE_TIMEOUT).should('be.visible').and('contain.text', 'What works in P2P');
    cy.get('#what-works [data-testid="network-capabilities"] [data-testid="network-block"] > b')
      .then(($titles) => [...$titles].map((title) => title.textContent))
      .should('deep.equal', ['Ready to use', 'In your network', 'Still limited']);
    // Feature by feature below: what a person cannot do first, each feature once
    cy.get('#what-works [data-testid="network-capability-group"]')
      .then(($groups) => [...$groups].map((group) => group.getAttribute('data-class')))
      .should('deep.equal', ['unavailable', 'network', 'slower', 'works']);
    cy.get('#what-works').should('contain.text', 'until homeservers offer an inbox');
    cy.get('#what-works [data-testid="network-capability-name"]')
      .then(($names) => [...$names].map((name) => name.textContent))
      .then((names) => expect(new Set(names).size, 'each feature once').to.equal(names.length));
    cy.get('#what-works').invoke('text').should('not.match', NOTE_MACHINERY_TEXT);
    cy.get('[data-testid="network-section-nav"] a').first().should('have.attr', 'href', '#reach');
    shootAll('what-works', () => cy.get('#what-works').scrollIntoView({ offset: { top: -140, left: 0 } }));

    // The sync details lead there too, on a desktop and on a phone: the same section on a screen of its own
    shootAll('sync-details', () =>
      cy.get('body').then(($body) => {
        if ($body.find('[data-testid="network-sync-sub"][data-page="what-works"]:visible').length > 0) return;
        cy.get('[data-testid="network-sync"]').filter(':visible').click();
        cy.get('[data-testid="network-sync-toggle"]').filter(':visible').click();
        cy.get('[data-testid="network-sync-row"][data-row="what-works"]').filter(':visible').click();
        cy.get('[data-testid="network-sync-sub"][data-page="what-works"]')
          .filter(':visible')
          .should('contain.text', 'What works in P2P')
          .find('[data-testid="network-capabilities"]')
          .should('exist');
      }),
    );
  });

  it('disables My network with its reason beside it while Reach reads only the people followed', () => {
    signInToLocalIndex(network.viewer);
    // My network chosen while the Reach covers it, then the Reach narrowed below it
    cy.get('[data-cy="network-reach-toggle"]').filter(':visible').click();
    cy.get('[data-cy="network-reach-toggle"]').filter(':visible').should('have.attr', 'aria-checked', 'true');
    walkTo('/settings/network');
    cy.get('#network-reach-1').filter(':visible').click();
    cy.get('[data-testid="network-sync"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.attr', 'data-network-state')
      .and('match', /^(upToDate|partial)$/);

    // The option is disabled and the feed shows All, the choice kept for a wider Reach; the reason sits right under
    // the gated options, once on the page, with a working way to the control
    walkTo('/home');
    cy.get('[data-cy="all-reach-toggle"]').filter(':visible').should('have.attr', 'aria-checked', 'true');
    cy.get('[data-cy="network-reach-toggle"]')
      .filter(':visible')
      .should('have.attr', 'aria-disabled', 'true')
      .and('have.attr', 'aria-checked', 'false')
      .invoke('attr', 'aria-describedby')
      .then((id) => cy.get(`#${CSS.escape(String(id))}`).should('have.attr', 'data-capability', 'feed.wot'));
    cy.get('[data-cy="tagged-as-reach-toggle"]').filter(':visible').should('have.attr', 'aria-disabled', 'true');
    note('feed.wot').should('have.length', 1).and('contain.text', 'My network needs a wider Reach.');
    cy.get('[data-cy="filter-reach-radiogroup"]')
      .filter(':visible')
      .find('[data-capability="feed.wot"]')
      .should('exist');
    // Clicking a disabled option selects nothing
    cy.get('[data-cy="network-reach-toggle"]').filter(':visible').click({ force: true });
    cy.get('[data-cy="all-reach-toggle"]').filter(':visible').should('have.attr', 'aria-checked', 'true');
    // All stays, and says it ranges over the network
    cy.get('[data-cy="all-reach-toggle"]').filter(':visible').trigger('pointermove').trigger('pointerenter');
    shootAll('reach-gate', () => cy.window().then((win) => win.scrollTo(0, 0)));
    // On a phone the filters sit in a drawer: the same disabled option, its reason under it
    cy.viewport(380, 844);
    cy.get('[data-cy="mobile-header-left-btn"]').filter(':visible').click();
    cy.get('[data-cy="network-reach-toggle"]').filter(':visible').should('have.attr', 'aria-disabled', 'true');
    cy.get('[data-cy="filter-reach-radiogroup"]')
      .filter(':visible')
      .find('[data-capability="feed.wot"]')
      .should('be.visible');
    cy.screenshot('walk-reach-gate-drawer-phone', { capture: 'viewport' });
    cy.get('body').type('{esc}');
    cy.viewport(DESKTOP.width, DESKTOP.height);
    note('feed.wot').find('[data-testid="capability-note-link"]').should('have.text', 'Change Reach').click();
    cy.location('pathname').should('eq', '/settings/network');
    cy.location('hash').should('eq', '#reach');
    cy.get('#reach', SETTLE_TIMEOUT).should('be.visible');

    cy.get('#network-reach-2', SETTLE_TIMEOUT).filter(':visible').click();
    // A wider Reach gives the choice back
    walkTo('/home');
    cy.get('[data-cy="network-reach-toggle"]').filter(':visible').should('have.attr', 'aria-checked', 'true');
  });

  it('shows nothing as loading while reading is paused or the device offline', () => {
    signInToLocalIndex(network.viewer);
    const { alice } = network;
    walkTo('/settings/network');
    cy.get('[data-testid="network-activity-pause"]', FIRST_SYNC_TIMEOUT).filter(':visible').click();
    cy.get('[data-testid="network-sync"]').filter(':visible').should('have.attr', 'data-network-state', 'paused');
    const noSkeleton = (path: string) => {
      cy.visit(path);
      cy.wait(2000);
      cy.get('body').should(($body) => {
        expect($body.find('[data-slot="skeleton"]:visible').length, `skeletons on ${path}`).to.equal(0);
      });
    };
    ['/home', `/profile/${alice.id}`].forEach(noSkeleton);
    cy.window().then((win) => {
      Object.defineProperty(win.navigator, 'onLine', { configurable: true, get: () => false });
      win.dispatchEvent(new Event('offline'));
    });
    cy.get('[data-testid="network-sync"]').filter(':visible').should('have.attr', 'data-network-state', 'offline');
    cy.wait(2000);
    cy.get('body').should(($body) => {
      expect($body.find('[data-slot="skeleton"]:visible').length, 'skeletons offline').to.equal(0);
    });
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

    // Search by reach needs a network: the filter is left out, and the page says once to sign in, with the way to
    walkTo(`/search?q=${encodeURIComponent(NETWORK_TEXTS.olgaNote.split(' ')[1])}`);
    cy.get('[data-cy="filter-reach-radiogroup"]').should('not.exist');
    cy.get('[data-testid="capability-note"]:visible').should('not.exist');
    cy.get('[data-cy="local-index-signed-out"]').filter(':visible').should('have.length', 1);
    cy.get('[data-cy="local-index-signed-out"]').filter(':visible').contains('button', 'Sign in').should('exist');
    shootAll('visitor-search', () => cy.window().then((win) => win.scrollTo(0, 0)));
  });

  it('gives a new account an empty Home with a way forward', () => {
    cy.onboardAsNewUser(`Walk Newcomer ${Date.now()}`);
    cy.get('[data-cy="network-empty"]', FIRST_SYNC_TIMEOUT).should('be.visible');
    cy.get('[data-cy="network-empty"]').within(() => {
      cy.contains('Find someone to follow').should('be.visible');
      cy.contains('Posts from people you follow will appear here.').should('be.visible');
      cy.contains('a', 'Find people').should('have.attr', 'href', '/search');
      cy.contains('a', 'Who to follow').should('have.attr', 'href', '/who-to-follow');
    });
    shootAll('empty-home', () => cy.get('[data-cy="network-empty"]').scrollIntoView());
    walkTo('/who-to-follow');
    cy.get('[data-testid="who-to-follow-empty"]').should('contain.text', 'Paste their pubky in search');
    shootAll('who-to-follow-empty', () => cy.get('[data-testid="who-to-follow-empty"]').scrollIntoView());
  });
});
