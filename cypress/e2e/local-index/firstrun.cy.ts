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

// Cypress's Chrome window is 1280 wide; a wider viewport is cut off at its right edge in page screenshots
const DESKTOP = { name: 'desktop', width: 1280, height: 900 } as const;
const PHONE = { name: 'phone', width: 380, height: 844 } as const;

/**
 * Stream reads the gate lets through before it holds the rest: the seed's own graph, profile and posts, so the feed
 * has the viewer's own post to show while the people they follow wait. Held reads are let go well inside the
 * crawler's 30 s deadline.
 */
const LET_THROUGH = 4;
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
  [DESKTOP, PHONE].forEach(({ name: viewport, width, height }) => {
    cy.viewport(width, height);
    cy.wait(300);
    shoot();
    cy.screenshot(`${name}-${viewport}`, { capture: 'viewport' });
  });
  cy.viewport(DESKTOP.width, DESKTOP.height);
};

const feedEnd = (kind: RegExp, options: Partial<Cypress.Timeoutable> = {}) =>
  cy
    .get('[data-testid="network-feed-end"]', options)
    .filter(':visible')
    .should('have.attr', 'data-kind')
    .and('match', kind);

describe('local index: the first run and the inline lines', () => {
  forbidNexusRequests();

  let network: LocalNetwork;
  /** Holds stream reads past the first few while closed, so a first read lasts as long as the screenshots take. */
  const gate = { open: true, passed: 0, held: [] as Array<() => void> };
  const closeGate = (letThrough = LET_THROUGH) =>
    cy.then(() => {
      Object.assign(gate, { open: false, passed: LET_THROUGH - letThrough });
    });
  const openGate = () =>
    cy.then(() => {
      gate.open = true;
      gate.held.splice(0).forEach((release) => release());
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
      if (gate.open) return undefined;
      gate.passed += 1;
      if (gate.passed <= LET_THROUGH) return undefined;
      return new Promise<void>((release) => {
        gate.held.push(release);
      });
    });
  });

  afterEach(() => openGate());

  it('reads the network in stages, shows posts as they arrive, then says where the feed ends', () => {
    cy.viewport(DESKTOP.width, DESKTOP.height);
    closeGate(0);
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    logPhase('signed in, on Home, every stream read held');

    // Nothing read yet: the empty feed says what is happening and how far each stage got
    cy.get('[data-testid="network-first-run"]', FIRST_SYNC_TIMEOUT).filter(':visible').should('exist');
    cy.contains('h3', 'Reading your network').should('be.visible');
    cy.get('[data-testid="network-first-run-stage"]').should('have.length', 3);
    shootBoth('firstrun-empty', () => cy.get('[data-testid="network-first-run"]').filter(':visible'));

    // The viewer's own reads go through: their post shows, with more arriving below it
    cy.then(() => {
      gate.passed = 0;
      gate.held.splice(0, LET_THROUGH).forEach((release) => release());
    });
    logPhase('the seed’s reads let through');
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.viewerRoot, FIRST_SYNC_TIMEOUT).should('be.visible');
    feedEnd(/^arriving$/, FIRST_SYNC_TIMEOUT);
    cy.get('[data-testid="network-feed-end"]')
      .filter(':visible')
      .should('contain.text', 'More posts arrive as your network is read');
    cy.contains('You’ve reached the end').should('not.exist');
    cy.contains("You've reached the end").should('not.exist');
    // Its tags may still arrive: a placeholder in the tag row, not an empty row
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.viewerRoot)
      .find('[data-testid="network-tags-arriving"]')
      .should('exist');
    cy.wait(PLACEHOLDER_FADE_MS);
    shootBoth('firstrun-arriving', () => cy.get('[data-testid="network-feed-end"]').filter(':visible'));
    setChromeHidden(true);
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.viewerRoot).screenshot('tags-arriving-desktop');
    setChromeHidden(false);

    // Everything let through: the posts of the people followed arrive below without a reload
    openGate();
    logPhase('stream reads let through');
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.bobNote, FIRST_SYNC_TIMEOUT).should('exist');
    cy.get('[data-testid="network-ring"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.attr', 'data-network-state', 'none');
    feedEnd(/^(everything|older)$/, FIRST_SYNC_TIMEOUT);
    cy.get('[data-testid="network-tags-arriving"]', FIRST_SYNC_TIMEOUT).should('not.exist');
    cy.get('[data-testid="network-feed-end"]').filter(':visible').scrollIntoView();
    shootBoth('firstrun-end', () => cy.get('[data-testid="network-feed-end"]').filter(':visible').scrollIntoView());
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
    cy.get('[data-testid="network-ring"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.attr', 'data-network-state', 'none');

    // A member says nothing; someone outside the network is read from their homeserver, and says so
    cy.visit(`/profile/${network.alice.id}`);
    cy.get('[data-cy="profile-username-header"]').filter(':visible').should('exist');
    cy.get('[data-testid="network-profile-note"]').should('not.exist');
    cy.visit(`/profile/${network.olga.id}`);
    cy.get('[data-testid="network-profile-note"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.text', 'Not in your network. Read directly from their homeserver');
    shootBoth('profile-outside', () => cy.scrollTo('top'));

    // Search says what it searches
    goToHomePage();
    cy.get('[data-cy="header-search-input"]').filter(':visible').click();
    cy.get('[data-testid="search-scope-note"]').filter(':visible').should('have.text', 'Searching your network');
    cy.screenshot('search-desktop', { capture: 'viewport' });
    cy.get('body').type('{esc}');

    // Hot tags are those of the network
    cy.visit('/hot');
    cy.contains('Hot in your network', FIRST_SYNC_TIMEOUT).should('be.visible');
    cy.screenshot('hot-desktop', { capture: 'viewport' });
  });
});
