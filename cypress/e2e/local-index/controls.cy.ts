import { waitForServiceWorker } from '../../support/common';
import { goToSettingsPage, openSettingsSection } from '../../support/header';
import {
  expectAppWithoutNexus,
  FIRST_SYNC_TIMEOUT,
  forbidNexusRequests,
  type LocalNetwork,
  localIndexStat,
  logPhase,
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
const reachTitle = () =>
  cy
    .get('[data-testid="network-reach"]', FIRST_SYNC_TIMEOUT)
    .filter(':visible')
    .find('[data-testid="network-block"]')
    .first()
    .find('b');
const section = (id: string) => cy.get(`[data-testid="network-${id}"]`).filter(':visible');
const choose = (id: string) => cy.get(`#${id}`).filter(':visible').click();
const confirmDialog = () => cy.get('[role="dialog"]').filter(':visible');
const state = (expected: RegExp) =>
  cy
    .get('[data-testid="network-sync"]', FIRST_SYNC_TIMEOUT)
    .filter(':visible')
    .should('have.attr', 'data-network-state')
    .and('match', expected);

const CONTROL_SECTIONS = ['reach', 'history', 'storage', 'saved-copy'];

const shootControls = (round: string) =>
  VIEWPORTS.forEach(({ name, width, height }) => {
    cy.viewport(width, height);
    CONTROL_SECTIONS.forEach((id) => {
      cy.get(`#${id}`).scrollIntoView();
      setChromeHidden(true);
      cy.get(`#${id}`).screenshot(`controls-${round}-${id}-${name}`);
      setChromeHidden(false);
    });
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

  it('changes reach, history, limit, pause, saved copy and rebuild, each with its effect on the index', () => {
    signInToLocalIndex(network.viewer);
    goToSettingsPage();
    openSettingsSection('network');
    cy.get('#reach').scrollIntoView();
    reachTitle().should('have.text', '3 people');

    // Reach: counted where read, Dan estimated from Carol's follows, which the index already holds
    section('reach').should('contain.text', '2 people').and('contain.text', '3 people');
    section('reach').should('contain.text', 'About 4 people');
    section('storage').find('[data-testid="network-block"] b').first().should('contain.text', 'of 50 MB used');
    shootControls('initial');

    // Three hops: asked first, with the estimate, then Dan joins the index's third hop
    choose('network-reach-3');
    confirmDialog()
      .should('contain.text', 'Read one step further?')
      .and('contain.text', 'About 4 people in reach, 1 more than now');
    shootDialog('reach-confirm');
    cy.viewport(DESKTOP.width, DESKTOP.height);
    cy.get('[data-testid="network-control-confirm"]').filter(':visible').should('contain.text', 'Read further').click();
    reachTitle().should('have.text', '4 people');
    localIndexStat('Users at hop 3', FIRST_SYNC_TIMEOUT).should(($value) => {
      expect(Number($value.text()), 'users three hops out').to.be.at.least(1);
    });
    logPhase('three hops');

    // One hop: Carol and Dan leave, and nobody the people followed follow is counted
    choose('network-reach-1');
    reachTitle().should('have.text', '2 people');
    section('reach').should('contain.text', 'You follow 2 people.').and('not.contain.text', 'They follow');
    logPhase('one hop');
    choose('network-reach-2');
    reachTitle().should('have.text', '3 people');

    // History: fewer days keeps every post of this network, all minutes old
    choose('network-history-7');
    cy.get('#network-history-7').filter(':visible').should('have.attr', 'data-state', 'checked');
    section('history').find('[data-testid="network-block"] b').first().should('have.text', 'Last 7 days');
    state(/^(upToDate|partial)$/);
    choose('network-history-30');

    // Storage limit: the figure follows, nothing of this small network is over it, so nothing asks
    choose('network-storage-10');
    cy.get('[role="dialog"]').should('not.exist');
    section('storage').find('[data-testid="network-block"] b').first().should('contain.text', 'of 10 MB used');
    choose('network-storage-50');

    // Pause, under Sync activity: the indicator says so, in this tab and after a reload, and Resume reads again
    cy.get('#activity').scrollIntoView();
    cy.get('[data-testid="network-activity-pause"]').filter(':visible').should('contain.text', 'Pause').click();
    state(/^paused$/);
    cy.get('[data-testid="network-activity-now"]').filter(':visible').should('contain.text', 'Paused on this device');
    cy.reload();
    state(/^paused$/);
    cy.get('[data-testid="network-activity-pause"]').filter(':visible').should('contain.text', 'Resume').click();
    state(/^(upToDate|partial|reading)$/);
    logPhase('paused and resumed');

    // Saved copy: off says so on the page; the delete asks first and leaves it off
    cy.get('#network-saved-copy-switch').filter(':visible').click();
    section('saved-copy').should('contain.text', 'Not kept from this device.');
    cy.get('#network-saved-copy-switch').filter(':visible').click();
    section('saved-copy').should('not.contain.text', 'Not kept from this device.');
    cy.get('[data-testid="network-saved-copy-delete"]').filter(':visible').click();
    confirmDialog().should('contain.text', 'Delete the saved copy?');
    cy.get('[data-testid="network-control-confirm"]').filter(':visible').click();
    cy.get('[role="dialog"]').should('not.exist');
    cy.get('#network-saved-copy-switch').filter(':visible').should('have.attr', 'data-state', 'unchecked');

    // Rebuild: asked first, then the store is read again from the start and holds the same network
    cy.get('[data-testid="network-storage-rebuild"]')
      .filter(':visible')
      .should('contain.text', 'Rebuild local index')
      .click();
    confirmDialog().should('contain.text', 'Rebuild local index?').and('contain.text', 'Pubky will reload your feed');
    shootDialog('rebuild-confirm');
    cy.viewport(DESKTOP.width, DESKTOP.height);
    cy.get('[data-testid="network-control-confirm"]')
      .filter(':visible')
      .should('contain.text', 'Rebuild index')
      .click();
    cy.get('[role="dialog"]').should('not.exist');
    reachTitle().should('have.text', '3 people');
    localIndexStat('First sync', FIRST_SYNC_TIMEOUT).should('have.text', 'Done');
    state(/^(upToDate|partial)$/);
    shootControls('final');
    logPhase('rebuilt and read again');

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
