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
  NETWORK_TEXTS,
  seedLocalNetwork,
  signInToLocalIndex,
} from '../../support/local-index';

// Every screen settles within this: a skeleton or spinner still showing after it never ends
const SETTLE_TIMEOUT = { timeout: 30_000 };
// What a screen shows when a read failed rather than answered
const FAILURE_TEXT = /Error:|cannot answer this read|Failed to load|Something went wrong/;

// Cypress's Chrome window is 1280 wide; a wider viewport is cut off at its right edge in page screenshots
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'phone', width: 380, height: 844 },
] as const;

/** A screenshot of the viewport on a desktop and on a phone, after `show` brings the subject into view. */
const shootBoth = (name: string, show: () => void) => {
  VIEWPORTS.forEach(({ name: viewport, width, height }) => {
    cy.viewport(width, height);
    cy.wait(300);
    show();
    cy.screenshot(`walk-${name}-${viewport}`, { capture: 'viewport' });
  });
  cy.viewport(VIEWPORTS[0].width, VIEWPORTS[0].height);
};

const showNote = (scope: string) => () =>
  cy
    .get(`[data-testid="network-scope-note"][data-scope="${scope}"]`)
    .filter(':visible')
    .scrollIntoView({ offset: { top: -300, left: 0 } });

/** Opens `path` and waits until no skeleton or spinner is left and no failure text shows. */
const walkTo = (path: string) => {
  logPhase('walking to', path);
  cy.visit(path);
  cy.get('body', SETTLE_TIMEOUT).should(($body) => {
    expect($body.find('[data-slot="skeleton"]:visible').length, `skeletons left on ${path}`).to.equal(0);
    expect($body.find('[data-testid="spinner"]:visible').length, `spinners left on ${path}`).to.equal(0);
  });
  cy.get('main, body')
    .first()
    .invoke('text')
    .then((text) => {
      expect(text, `failure text on ${path}`).not.to.match(FAILURE_TEXT);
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

    // Notifications say who they cannot hold
    walkTo('/profile');
    cy.get('[data-testid="network-scope-note"][data-scope="notifications"]').filter(':visible').should('exist');
    shootBoth('notifications', showNote('notifications'));

    // A post's replies come from the network, and the page says so
    walkTo(`/post/${viewer.id}/${posts.viewerRoot.id}`);
    cy.get('[data-cy="single-post-card"]').filter(':visible').should('contain.text', NETWORK_TEXTS.viewerRoot);
    cy.contains(NETWORK_TEXTS.aliceReply).should('be.visible');
    cy.contains(NETWORK_TEXTS.olgaReply).should('not.exist');
    cy.get('[data-testid="network-scope-note"][data-scope="replies"]').filter(':visible').should('exist');
    shootBoth('replies', showNote('replies'));
    walkTo('/who-to-follow');
    shootBoth('who-to-follow', () => cy.get('[data-cy="who-to-follow-page"]').should('be.visible'));
  });

  it('searches the text of the posts this device holds', () => {
    // A query takes at most 30 characters: the run's id and one word name one seeded post
    const runId = NETWORK_TEXTS.aliceAfterEdit.split(' ')[1];
    signInToLocalIndex(network.viewer);
    walkTo(`/search?q=${encodeURIComponent(`${runId} after`)}`);
    cy.get('[data-testid="network-scope-note"][data-scope="search"]').filter(':visible').should('exist');
    cy.get('[data-cy="post-search-results"]', SETTLE_TIMEOUT).should('contain.text', NETWORK_TEXTS.aliceAfterEdit);
    shootBoth('search', () => cy.window().then((win) => win.scrollTo(0, 0)));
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
    cy.get('[data-testid="network-scope-note"][data-scope="replies"]').filter(':visible').should('exist');
    shootBoth('visitor-post', showNote('replies'));
  });

  it('gives a new account an empty Home with a way forward', () => {
    cy.onboardAsNewUser(`Walk Newcomer ${Date.now()}`);
    cy.get('[data-cy="network-empty"]', FIRST_SYNC_TIMEOUT).should('be.visible');
    cy.get('[data-cy="network-empty"]').within(() => {
      cy.contains('a', 'Find people').should('have.attr', 'href', '/search');
      cy.contains('a', 'Who to follow').should('have.attr', 'href', '/who-to-follow');
    });
    shootBoth('empty-home', () => cy.get('[data-cy="network-empty"]').scrollIntoView());
    walkTo('/who-to-follow');
    cy.get('[data-testid="who-to-follow-empty"]').should('contain.text', 'paste their pubky in search');
    shootBoth('who-to-follow-empty', () => cy.get('[data-testid="who-to-follow-empty"]').scrollIntoView());
  });
});
