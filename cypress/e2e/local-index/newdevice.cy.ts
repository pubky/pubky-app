import { waitForServiceWorker } from '../../support/common';
import { expectTimelineContains } from '../../support/feeds';
import { goToHomePage } from '../../support/header';
import {
  expectAppWithoutNexus,
  FIRST_SYNC_TIMEOUT,
  forbidNexusRequests,
  type LocalNetwork,
  localIndexStat,
  logPhase,
  NETWORK_TEXTS,
  openLocalIndexStatus,
  seedLocalNetwork,
  signInToLocalIndex,
} from '../../support/local-index';

// The first save follows the first sync; room for a slow runner
const SAVE_TIMEOUT = { timeout: 90_000 };

/** The value next to `label` in the Network page's saved copy section, e.g. 'Files read at start'. */
const savedCopyValue = (label: string, options: Partial<Cypress.Timeoutable> = {}) =>
  cy
    .get('[data-testid="network-saved-copy"]', options)
    .filter(':visible')
    .contains('dt', new RegExp(`^${Cypress._.escapeRegExp(label)}$`), options)
    .next('dd', options);

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

// A device that starts from the account's saved copy, rather than crawling the network itself, is what a second
// device does today and what a device does when an always-on indexer (a Nook) wrote the copy for it. Clearing this
// device drops its database and its writer id with it, and keeps the saved copy: the state of a new device.
describe('local index: a new device starts from the saved copy', () => {
  forbidNexusRequests();

  let network: LocalNetwork;

  before(() => {
    logPhase('opening the app');
    cy.visit('/');
    expectAppWithoutNexus();
    seedLocalNetwork().then((seeded) => {
      network = seeded;
    });
    logPhase('network seeded');
    waitForServiceWorker();
    logPhase('service worker ready');
  });

  it('reads the saved copy instead of crawling again, and logs both times', () => {
    let startedAt = 0;
    let crawlMs = 0;
    let savedCopyMs = 0;

    // First device: crawls the network and saves it
    cy.then(() => {
      startedAt = Date.now();
    });
    signInToLocalIndex(network.viewer);
    expectTimelineContains(NETWORK_TEXTS.bobNote);
    cy.then(() => {
      crawlMs = Date.now() - startedAt;
    });
    logPhase('first device: network on Home');

    openLocalIndexStatus();
    savedCopyValue('Updated by this device', SAVE_TIMEOUT).should('not.have.text', 'Never');
    logPhase('first device: saved copy written');

    // New device: an empty store with the saved copy still in the account's storage
    cy.get('[data-testid="network-control-clear-button"]').filter(':visible').click();
    cy.get('[role="dialog"]').filter(':visible').should('contain.text', 'Clear this device?');
    cy.then(() => {
      startedAt = Date.now();
    });
    cy.get('[data-testid="network-control-confirm"]').filter(':visible').click();
    cy.get('[role="dialog"]').should('not.exist');

    savedCopyValue('Files read at start', FIRST_SYNC_TIMEOUT).should(($value) => {
      expect(Number($value.text().replace(/\D/g, '')), 'saved files read at start').to.be.greaterThan(0);
    });
    savedCopyValue('Files refused').should('have.text', '0');
    // Clearing renders the page again with its counters folded away
    cy.get('[data-testid="network-advanced-toggle"]')
      .filter(':visible')
      .then(($toggle) => {
        if ($toggle.attr('aria-expanded') !== 'true') cy.wrap($toggle).click();
      });
    localIndexStat('First sync', FIRST_SYNC_TIMEOUT).should('have.text', 'Done');
    goToHomePage();
    expectTimelineContains(NETWORK_TEXTS.bobNote);
    cy.then(() => {
      savedCopyMs = Date.now() - startedAt;
    });
    logPhase('new device: network on Home');

    // Not asserted: on the seeded network both are seconds, and a runner's speed varies more than they differ
    cy.then(() =>
      cy.task(
        'log',
        `new device timing: sign-in and crawl to the network on Home ${seconds(crawlMs)}, ` +
          `start from the saved copy to the network on Home ${seconds(savedCopyMs)}`,
        { log: false },
      ),
    );
  });
});
