import { waitForServiceWorker } from '../../support/common';
import { goToHomePage } from '../../support/header';
import {
  expectAppWithoutNexus,
  FIRST_SYNC_TIMEOUT,
  forbidNexusRequests,
  type LocalNetwork,
  logPhase,
  NETWORK_TEXTS,
  seedLocalNetwork,
} from '../../support/local-index';

const DESKTOP = { name: 'desktop', width: 1280, height: 900 } as const;
const WIDE = { name: 'wide', width: 1920, height: 1080 } as const;
const PHONE = { name: 'phone', width: 380, height: 844 } as const;

// The tags placeholder fades in late, so a short fill never flashes it
const PLACEHOLDER_FADE_MS = 1200;

/** Fixed and sticky chrome would sit over an element scrolled to the top of a screenshot. */
const setChromeHidden = (hidden: boolean) =>
  cy.document().then((doc) => {
    doc.querySelectorAll<HTMLElement>('body *').forEach((element) => {
      const position = doc.defaultView?.getComputedStyle(element).position;
      if (position === 'fixed' || position === 'sticky' || element.dataset.chromeHidden === 'true') {
        element.style.visibility = hidden ? 'hidden' : '';
        element.dataset.chromeHidden = hidden ? 'true' : '';
      }
    });
  });

const shootBoth = (name: string, shoot: () => void) => {
  [DESKTOP, WIDE, PHONE].forEach(({ name: viewport, width, height }) => {
    cy.viewport(width, height);
    cy.wait(300);
    shoot();
    cy.screenshot(`${name}-${viewport}`, { capture: 'viewport' });
  });
  cy.viewport(DESKTOP.width, DESKTOP.height);
};

// The window is not always the element that scrolls: center the end line wherever it sits
const centerFeedEnd = () =>
  cy
    .get('[data-testid="network-feed-end"]')
    .filter(':visible')
    .then(($end) => $end[0].scrollIntoView({ block: 'center' }));

const feedEnd = (kind: RegExp, options: Partial<Cypress.Timeoutable> = {}) =>
  cy
    .get('[data-testid="network-feed-end"]', options)
    .filter(':visible')
    .should('have.attr', 'data-kind')
    .and('match', kind);

describe('local index: the first run and the inline lines', () => {
  forbidNexusRequests();

  let network: LocalNetwork;
  /**
   * Holds the reads of posts and tags while closed, so a first read lasts as long as the screenshots take: `graph`
   * lets the follows and profiles through, `seed` also the viewer's own posts. Held reads are let go well inside the
   * crawler's 30 s deadline.
   */
  const gate = {
    mode: 'open' as 'open' | 'graph' | 'seed',
    held: [] as Array<{ users: string[]; release: () => void }>,
  };
  const seedOnly = (users: string[]) => users.length === 1 && users[0] === network.viewer.id;
  const setGate = (mode: typeof gate.mode) =>
    cy.then(() => {
      gate.mode = mode;
      const passing = gate.held.filter(({ users }) => mode === 'open' || (mode === 'seed' && seedOnly(users)));
      gate.held = gate.held.filter((entry) => !passing.includes(entry));
      passing.forEach(({ release }) => release());
    });

  before(() => {
    cy.visit('/');
    expectAppWithoutNexus();
    seedLocalNetwork().then((seeded) => {
      network = seeded;
    });
    logPhase('network seeded');
    waitForServiceWorker();
  });

  beforeEach(() => {
    cy.intercept({ url: /\/events-stream(\?|$)/ }, (req) => {
      if (gate.mode === 'open') return undefined;
      const url = new URL(req.url);
      if (!url.searchParams.getAll('path').some((path) => path.includes('/posts/'))) return undefined;
      const users = url.searchParams.getAll('user').map((user) => user.split(':')[0]);
      if (gate.mode === 'seed' && seedOnly(users)) return undefined;
      return new Promise<void>((release) => {
        gate.held.push({ users, release });
      });
    });
  });

  afterEach(() => setGate('open'));

  it('reads the network in stages, shows posts as they arrive, then says where the feed ends', () => {
    cy.viewport(DESKTOP.width, DESKTOP.height);
    setGate('graph');
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    logPhase('signed in, on Home, reads of posts held');

    // Nothing read yet: the empty feed says what is happening and how far each stage got
    cy.get('[data-testid="network-first-run"]', FIRST_SYNC_TIMEOUT).filter(':visible').should('exist');
    cy.contains('h3', 'Reading your network').should('be.visible');
    // You, the people you follow, the people they follow, then the tags
    cy.get('[data-testid="network-first-run-stage"]').should('have.length', 4);
    // and says a first read takes a moment, with the way to what works
    cy.get('[data-testid="capability-note"][data-capability="first_read"]')
      .filter(':visible')
      .should('have.attr', 'data-class', 'slower')
      .find('[data-testid="capability-note-link"]')
      .should('have.attr', 'href', '/settings/network#what-works');
    shootBoth('firstrun-empty', () => cy.get('[data-testid="network-first-run"]').filter(':visible'));

    // The viewer's own reads go through: their post shows, with more arriving below it
    setGate('seed');
    logPhase('the viewer’s own posts let through');
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.viewerRoot, FIRST_SYNC_TIMEOUT).should('be.visible');
    feedEnd(/^arriving$/, FIRST_SYNC_TIMEOUT);
    cy.get('[data-testid="network-feed-end"]')
      .filter(':visible')
      .should('contain.text', 'More posts arrive as your network is read');
    // and the state in the sync indicator's own ring and words
    cy.get('[data-testid="network-feed-end-sentence"]')
      .filter(':visible')
      .invoke('text')
      .should('match', /^(Syncing|Feed ready)$/);
    cy.get('[data-testid="network-feed-end-sentence"] [data-testid="network-sync-ring"]')
      .filter(':visible')
      .should('have.attr', 'data-kind')
      .and('match', /^(syncing|feedReady)$/);
    cy.contains("You've reached the end").should('not.exist');
    // Its tags may still arrive: a placeholder in the tag row, not an empty row
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.viewerRoot)
      .find('[data-testid="network-tags-arriving"]')
      .should('exist');
    // and its tag count waits too, rather than saying zero
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.viewerRoot)
      .find('[data-testid="post-tag-count-arriving"]')
      .should('exist');
    cy.wait(PLACEHOLDER_FADE_MS);
    shootBoth('firstrun-arriving', centerFeedEnd);
    setChromeHidden(true);
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.viewerRoot).screenshot('tags-arriving-desktop');
    setChromeHidden(false);

    // Everything let through: Home keeps the post it shows, and the newer posts of the people followed wait behind the
    // new posts button, as with Nexus
    setGate('open');
    logPhase('every read let through');
    cy.get('[data-testid="network-sync"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.attr', 'data-network-state', 'upToDate');
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.bobNote).should('not.exist');
    cy.get('[data-cy="new-posts-button"]', FIRST_SYNC_TIMEOUT).filter(':visible').click();
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.bobNote, FIRST_SYNC_TIMEOUT).should('exist');
    feedEnd(/^(everything|older)$/, FIRST_SYNC_TIMEOUT);
    cy.get('[data-testid="network-tags-arriving"]', FIRST_SYNC_TIMEOUT).should('not.exist');
    cy.get('[data-testid="post-tag-count-arriving"]').should('not.exist');
    cy.get('[data-testid="network-feed-end"]').filter(':visible').screenshot('feed-end-desktop');
    // A shot taken while an image decodes shows its empty frame: wait until every image in view has its pixels
    shootBoth('firstrun-end', () => {
      centerFeedEnd();
      cy.get('body', FIRST_SYNC_TIMEOUT).should(($body) => {
        const win = $body[0].ownerDocument.defaultView as Window;
        const inView = [...$body[0].querySelectorAll<HTMLImageElement>('main img')].filter((image) => {
          const box = image.getBoundingClientRect();
          return box.width > 0 && box.bottom > 0 && box.top < win.innerHeight;
        });
        for (const image of inView) {
          expect(image.complete && image.naturalWidth > 0, `image ${image.src} loaded`).to.equal(true);
        }
      });
    });
    logPhase('up to date');

    // A returning visit reads from the store: no first run, no flash of the empty state
    cy.reload();
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.viewerRoot, FIRST_SYNC_TIMEOUT).should('be.visible');
    cy.get('[data-testid="network-first-run"]').should('not.exist');
    cy.get('[data-testid="network-feed-end"][data-kind="arriving"]').should('not.exist');
  });

  it('says on a profile who is outside the network, and that search and hot tags range over it', () => {
    cy.viewport(DESKTOP.width, DESKTOP.height);
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    cy.get('[data-testid="network-sync"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.attr', 'data-network-state', 'upToDate');

    // A member says nothing; someone outside the network is read from their homeserver, and says so
    cy.visit(`/profile/${network.alice.id}`);
    cy.get('[data-cy="profile-username-header"]').filter(':visible').should('exist');
    cy.get('[data-testid="network-profile-note"]').should('not.exist');
    cy.get('[data-capability="outside.on_demand"]').should('not.exist');
    cy.visit(`/profile/${network.olga.id}`);
    cy.get('[data-testid="capability-note"][data-capability="outside.on_demand"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('contain.text', 'Not in your network. Loaded from their homeserver.');
    shootBoth('profile-outside', () => cy.scrollTo('top', { ensureScrollable: false }));

    // Search says what it searches
    goToHomePage();
    cy.get('[data-cy="header-search-input"]').filter(':visible').click();
    cy.get('[data-testid="capability-note"][data-capability="search.people"]')
      .filter(':visible')
      .should('contain.text', 'People from your network only. Paste a pubky to find anyone.')
      .find('[data-testid="capability-note-link"]')
      .should('have.attr', 'href', '/settings/network#what-works');
    cy.screenshot('search-desktop', { capture: 'viewport' });
    cy.get('body').type('{esc}');

    // Hot tags are those of the network
    cy.visit('/hot');
    cy.contains('Hot in your network', FIRST_SYNC_TIMEOUT).should('be.visible');
    cy.screenshot('hot-desktop', { capture: 'viewport' });
  });
});
