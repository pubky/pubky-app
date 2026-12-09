import { slowCypressDown } from 'cypress-slow-down';
import { waitForServiceWorker } from '../../support/common';
import {
  expectAppWithoutNexus,
  forbidNexusRequests,
  type LocalNetwork,
  logPhase,
  NETWORK_TEXTS,
  openLocalIndexStatus,
  seedLocalNetwork,
  signInToLocalIndex,
} from '../../support/local-index';
import { HasBackedUp } from '../../support/types/enums';

// A reload shows Home from the device's own store; the reload spec in network.cy.ts bounds it the same
const SAME_DEVICE_FEED_TIMEOUT = { timeout: 10_000 };
// A CI cold sign-in lands on Home after 25 s and its first sync ends 12 s later; a later sign-in on a stored index
// lands in 5 s. A new device applies the saved copy on top of that sign-in, so 30 s after landing leaves room for a
// slow runner and still catches a Home that waits for the network
const NEW_DEVICE_FEED_TIMEOUT = { timeout: 30_000 };
// The save follows the first sync by up to the save interval (60 s)
const SAVED_COPY_TIMEOUT = { timeout: 90_000 };

type Diagnostics = {
  status: { savedIndex: { appliedFiles: number; lastSavedAt: number | null } | null };
  log: Array<{ kind: string; applied?: number }>;
};

/** The Network page's "Copy diagnostics", read back from the clipboard. */
const readDiagnostics = (): Cypress.Chainable<Diagnostics> => {
  cy.get('#network-copy-diagnostics').filter(':visible').click();
  cy.contains('Diagnostics copied').should('be.visible');
  return cy
    .window()
    .then((win) => {
      win.focus();
      return win.navigator.clipboard.readText();
    })
    .then((text) => JSON.parse(text) as Diagnostics);
};

/** Every read of a homeserver's event stream fails, so only a store or a saved copy can tell who posted what. */
const failEventStreams = () => cy.intercept({ url: /\/events-stream(\?|$)/ }, { statusCode: 503 });

const expectHomeShowsNetwork = (options: Partial<Cypress.Timeoutable>) => {
  [NETWORK_TEXTS.bobNote, NETWORK_TEXTS.aliceAfterEdit, NETWORK_TEXTS.viewerRoot].forEach((text) => {
    cy.contains('[data-cy="timeline-container"] [data-cy="post-card"]', text, options).should('be.visible');
  });
};

describe('local index: warm starts without Nexus', () => {
  forbidNexusRequests();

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

  it('saves a copy of the index once the first read is done', () => {
    signInToLocalIndex(network.viewer);
    openLocalIndexStatus();
    cy.contains('[data-testid="network-log-entry"]', /Saved copy (updated|folded)/, SAVED_COPY_TIMEOUT).should(
      'exist',
    );
    readDiagnostics().then((diagnostics) => {
      expect(diagnostics.status.savedIndex?.lastSavedAt, 'saved copy time').to.be.a('number');
    });
    logPhase('saved copy written');
  });

  it('shows Home after a reload from the device store', () => {
    signInToLocalIndex(network.viewer);
    failEventStreams();
    cy.reload();
    logPhase('reloaded');
    expectHomeShowsNetwork(SAME_DEVICE_FEED_TIMEOUT);
    logPhase('Home shows the network after the reload');
  });

  it('shows Home on a new device from the saved copy alone', () => {
    signInToLocalIndex(network.viewer);
    // Sign-out deletes this device's index database and leaves the copy on the homeserver
    cy.signOut(HasBackedUp.Yes);
    logPhase('signed out');

    // The copy is the only record of who posted: no event stream answers on this device
    failEventStreams();
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    logPhase('signed in on the new device');
    expectHomeShowsNetwork(NEW_DEVICE_FEED_TIMEOUT);
    logPhase('Home shows the network on the new device');

    openLocalIndexStatus();
    readDiagnostics().then((diagnostics) => {
      expect(diagnostics.status.savedIndex?.appliedFiles, 'saved files applied').to.be.greaterThan(0);
      const applied = diagnostics.log
        .filter(({ kind }) => kind === 'saved.loaded')
        .reduce((sum, entry) => sum + (entry.applied ?? 0), 0);
      expect(applied, 'files the saved.loaded entries applied').to.be.greaterThan(0);
    });
  });
});
