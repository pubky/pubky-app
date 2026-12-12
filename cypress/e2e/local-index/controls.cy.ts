import { waitForServiceWorker } from '../../support/common';
import { goToSettingsPage, openSettingsSection } from '../../support/header';
import {
  expectAppWithoutNexus,
  FIRST_SYNC_TIMEOUT,
  forbidNexusRequests,
  type LocalNetwork,
  logPhase,
  NETWORK_NAMES,
  openDeveloperDetails,
  seedLocalNetwork,
  signInToLocalIndex,
} from '../../support/local-index';
import { createPostViaApi, followUserViaApi, seedUserViaApi } from '../../support/seed';
import type { SeededUser } from '../../support/types/seed';

// Cypress's Chrome window is 1280 wide; a wider viewport is cut off at its right edge in page screenshots
const DESKTOP = { name: 'desktop', width: 1280, height: 900 } as const;
const PHONE = { name: 'phone', width: 380, height: 844 } as const;
const VIEWPORTS = [DESKTOP, PHONE] as const;
const DAN = 'Local Dan';

/** Fixed and sticky chrome would sit over a section scrolled to the top, or repeat in a stitched page. */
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

// The page counts again a few seconds after the index changes, so a figure can lag a sync by that much
const figure = (id: string) => cy.get(`[data-testid="network-figure-${id}"]`, FIRST_SYNC_TIMEOUT).filter(':visible');
const feedValue = (label: string) =>
  cy
    .get('[data-testid="network-feeds"]', FIRST_SYNC_TIMEOUT)
    .filter(':visible')
    .contains('dt', label)
    .siblings('dd')
    .first();
const control = (id: string) => cy.get(`[data-testid="network-control-${id}"]`).filter(':visible');
const choose = (label: string) =>
  cy.contains('[data-testid="network-controls"] label', label).filter(':visible').click();
const confirmDialog = () => cy.get('[role="dialog"]').filter(':visible');
const state = (expected: string | RegExp) =>
  cy
    .get('[data-testid="network-state"]', FIRST_SYNC_TIMEOUT)
    .filter(':visible')
    .should('have.attr', 'data-network-state')
    .and('match', typeof expected === 'string' ? new RegExp(`^${expected}$`) : expected);

const shootControls = (round: string) =>
  VIEWPORTS.forEach(({ name, width, height }) => {
    cy.viewport(width, height);
    cy.get('#controls').scrollIntoView();
    setChromeHidden(true);
    cy.get('#controls').screenshot(`controls-${round}-${name}`);
    setChromeHidden(false);
  });

const shootDialog = (file: string) =>
  VIEWPORTS.forEach(({ name, width, height }) => {
    cy.viewport(width, height);
    // The dialog zooms in for 150 ms
    cy.wait(400);
    cy.screenshot(`controls-${file}-${name}`, { capture: 'viewport' });
  });

describe('local index: controls', () => {
  forbidNexusRequests();

  let network: LocalNetwork;
  let dan: SeededUser;

  before(() => {
    cy.visit('/');
    expectAppWithoutNexus();
    seedLocalNetwork().then((seeded) => {
      network = seeded;
    });
    // Three hops out: Carol, whom Alice follows, follows Dan
    seedUserViaApi(DAN, { bio: 'Seeded for the local index (dan)' }).then((user) => {
      dan = user;
    });
    cy.then(() => {
      createPostViaApi(dan, `local ${Date.now()} dan three hops out`);
      followUserViaApi(network.carol, dan);
    });
    logPhase('network seeded');
    waitForServiceWorker();
  });

  it('changes reach, history, limit, pause, saved copy and clear, each with its effect on the index', () => {
    signInToLocalIndex(network.viewer);
    goToSettingsPage();
    openSettingsSection('network');
    openDeveloperDetails();
    cy.get('[data-testid="network-section-nav"]').filter(':visible').contains('a', 'Controls').click();
    figure('people').should('have.text', '3');
    feedValue('All').invoke('text').as('allAtTwoHops', { type: 'static' });

    // Reach: counted where read, Dan estimated from Carol's follows, which the index already holds
    control('reach').should('contain.text', '2 people').and('contain.text', '3 people');
    control('reach').should('contain.text', 'About 4 people');
    control('storage').find('[data-testid="network-control-storage-figure"]').should('contain.text', 'of 50 MB');
    shootControls('initial');

    // Three hops: asked first, with the estimate, then Dan joins and his post is in the All feed
    choose('And one step further');
    confirmDialog()
      .should('contain.text', 'Read one step further?')
      .and('contain.text', 'About 4 people in reach, 1 more than now');
    shootDialog('reach-confirm');
    cy.viewport(DESKTOP.width, DESKTOP.height);
    cy.get('[data-testid="network-control-confirm"]').filter(':visible').click();
    figure('people').should('have.text', '4');
    cy.get('[data-testid="network-hop-3"]').filter(':visible').should('contain.text', '1 person');
    cy.contains('[data-testid="network-person-name"]', DAN).should('exist');
    cy.get<string>('@allAtTwoHops').then((before) => feedValue('All').should('have.text', String(Number(before) + 1)));
    logPhase('three hops');

    // One hop: Carol and Dan leave, and their posts leave the All feed
    choose('People you follow');
    figure('people').should('have.text', '2');
    cy.get('[data-testid="network-hop-2"]').should('not.exist');
    cy.contains('[data-testid="network-person-name"]', NETWORK_NAMES.carol).should('not.exist');
    cy.get<string>('@allAtTwoHops').then((before) => feedValue('All').should('have.text', String(Number(before) - 1)));
    logPhase('one hop');
    choose('And the people they follow');
    figure('people').should('have.text', '3');

    // History: fewer days keeps every post of this network, all minutes old
    choose('7 days');
    state(/^(upToDate|partial)$/);
    feedValue('Following').should('have.text', '5');
    choose('30 days');

    // Storage limit: the figure follows, nothing of this small network is over it
    choose('10 MB');
    control('storage').find('[data-testid="network-control-storage-figure"]').should('contain.text', 'of 10 MB');
    choose('50 MB');

    // Pause: the monitor and the page say so, in this tab and after a reload, and resume
    choose('Pause');
    state('paused');
    cy.get('[data-testid="network-monitor"]').filter(':visible').should('have.attr', 'data-network-state', 'paused');
    cy.get('[data-testid="network-state"]').filter(':visible').should('contain.text', 'Paused on this device');
    shootControls('paused');
    cy.reload();
    state('paused');
    cy.get('#network-control-pause-switch').filter(':visible').should('have.attr', 'data-state', 'checked');
    cy.get('#network-control-pause-switch').filter(':visible').click();
    state(/^(upToDate|partial|reading)$/);
    logPhase('paused and resumed');

    // Saved copy: off says so on the page; the delete asks first and leaves it off
    cy.get('#network-control-saved-switch').filter(':visible').click();
    cy.get('[data-testid="network-saved-copy"]').filter(':visible').should('contain.text', 'keeps no saved copy');
    cy.get('#network-control-saved-switch').filter(':visible').click();
    cy.get('[data-testid="network-control-saved-delete"]').filter(':visible').click();
    confirmDialog().should('contain.text', 'Delete the saved copy?');
    cy.get('[data-testid="network-control-confirm"]').filter(':visible').click();
    cy.get('[role="dialog"]').should('not.exist');
    cy.get('#network-control-saved-switch').filter(':visible').should('have.attr', 'data-state', 'unchecked');
    cy.get('[data-testid="network-controls-status"]').should('not.exist');

    // Clear: asked first, then the store is read again from the start and holds the same network
    cy.get('[data-testid="network-control-clear-button"]').filter(':visible').click();
    confirmDialog().should('contain.text', 'Clear this device?');
    shootDialog('clear-confirm');
    cy.viewport(DESKTOP.width, DESKTOP.height);
    cy.get('[data-testid="network-control-confirm"]').filter(':visible').click();
    cy.get('[role="dialog"]').should('not.exist');
    figure('people').should('have.text', '3');
    feedValue('Following').should('have.text', '5');
    shootControls('final');
    logPhase('cleared and read again');

    // The line under a profile outside the network, in the app's secondary text
    cy.visit(`/profile/${network.olga.id}`);
    cy.get('[data-testid="capability-note"][data-capability="outside.on_demand"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('contain.text', 'Not in your network. Loaded from their homeserver.');
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      cy.scrollTo('top', { ensureScrollable: false });
      cy.screenshot(`controls-profile-note-${name}`, { capture: 'viewport' });
    });
  });
});
