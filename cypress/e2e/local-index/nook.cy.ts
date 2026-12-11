import { waitForServiceWorker } from '../../support/common';
import { expectTimelineContains } from '../../support/feeds';
import { goToHomePage } from '../../support/header';
import {
  expectAppWithoutNexus,
  FIRST_SYNC_TIMEOUT,
  forbidNexusRequests,
  type LocalNetwork,
  logPhase,
  NETWORK_TEXTS,
  openLocalIndexStatus,
  seedLocalNetwork,
  signInToLocalIndex,
} from '../../support/local-index';
import { approvePubkyAuthViaApi } from '../../support/seed';
import type { SavedFileSummary } from '../../support/types/seed';

// The Nook reads the network and folds the saved copy within seconds of the approval; the page reads `hot` every 5 s
const NOOK_ON_TIMEOUT = { timeout: 90_000 };

// The social domain's saved index folder (format 6), as `savedIndex.layout.ts` names it
const SAVED_FOLDER = '/priv/app.pubky/v1/index/6/gbb13a/';
// The Nook reads the circle a few seconds after the approval and saves it at its next write, a fold of `hot` or its delta
const NOOK_SAVED_MS = 90_000;
const NOOK_SAVED_POLL_MS = 2_000;

/**
 * Waits until a file the Nook wrote in the folder holds `post`, so the device that starts next loads the circle from
 * the Nook's files and not a folder saved before the Nook read anyone. Yields that file.
 */
const nookSaved = (
  userId: string,
  post: { authorId: string; id: string },
  deadline = Date.now() + NOOK_SAVED_MS,
): Cypress.Chainable<SavedFileSummary> =>
  cy.task<SavedFileSummary[]>('readSavedFolder', { userId, folder: SAVED_FOLDER }, { log: false }).then((files) => {
    const saved = files.find(
      ({ writer, runs }) =>
        writer.startsWith('nook-') &&
        runs.some(
          ({ author, records }) =>
            author === post.authorId && records.some((path) => path.includes(`/posts/${post.id}/`)),
        ),
    );
    if (saved !== undefined) return cy.wrap(saved, { log: false });
    if (Date.now() > deadline) throw new Error(`the Nook did not save the post in time: ${JSON.stringify(files)}`);
    cy.wait(NOOK_SAVED_POLL_MS, { log: false });
    return nookSaved(userId, post, deadline);
  });

const savedCopyValue = (label: string, options: Partial<Cypress.Timeoutable> = {}) =>
  cy
    .get('[data-testid="network-saved-copy"]', options)
    .filter(':visible')
    .contains('dt', new RegExp(`^${Cypress._.escapeRegExp(label)}$`), options)
    .next('dd', options);

const nook = (options: Partial<Cypress.Timeoutable> = {}) =>
  cy.get('[data-testid="network-nook"]', options).filter(':visible', options);

// Needs a Nook (pubky-nexus `nexus-nook run`) on the same testnet, its enrollment server at the app's
// PUBKY_RUNTIME_NOOK_URL. No CI stack runs one yet, so the e2e workflow's matrix leaves this spec out: run it locally.
describe('local index: a Nook keeps the saved copy a new device starts from', () => {
  forbidNexusRequests();

  let network: LocalNetwork;

  before(() => {
    logPhase('opening the app');
    cy.visit('/');
    expectAppWithoutNexus();
    seedLocalNetwork().then((seeded) => {
      network = seeded;
    });
    waitForServiceWorker();
    logPhase('network seeded');
  });

  it('enrolls in the Nook from the Network page, and a cleared device loads the feed from the Nook’s files', () => {
    signInToLocalIndex(network.viewer);
    expectTimelineContains(NETWORK_TEXTS.bobNote);
    openLocalIndexStatus();

    // This device keeps no saved copy, so the copy a cleared device reads can only be the Nook's
    cy.get('[data-testid="network-control-saved-delete"]').filter(':visible').click();
    cy.get('[data-testid="network-control-confirm"]').filter(':visible').click();
    cy.get('[role="dialog"]').should('not.exist');
    cy.get('#network-control-saved-switch').filter(':visible').should('have.attr', 'data-state', 'unchecked');
    logPhase('saved copy deleted, this device keeps none');

    nook().should('have.attr', 'data-nook-state', 'off');
    cy.get('[data-testid="network-nook-connect"]').filter(':visible').click();
    nook().should('have.attr', 'data-nook-state', 'approve');
    cy.get('[data-testid="network-nook-link"]')
      .filter(':visible')
      .invoke('attr', 'href')
      .then((url) => {
        expect(url, 'the Nook’s enrollment link').to.match(/^pubkyauth:\/\//);
        approvePubkyAuthViaApi(network.viewer.name, String(url));
      });
    logPhase('Nook link approved');
    nook(NOOK_ON_TIMEOUT).should('have.attr', 'data-nook-state', 'on').and('contain.text', 'Nook on');
    logPhase('Nook on');
    nookSaved(network.viewer.id, network.posts.bobReply).then((file) => {
      const records = file.runs.reduce((sum, { records }) => sum + records.length, 0);
      const located = file.members.filter(({ homeserver }) => homeserver !== null).length;
      logPhase(
        `the Nook saved the circle in ${file.path}: ${file.members.length} members (${located} with a homeserver), ${file.runs.length} scopes, ${records} records`,
      );
    });

    // A new device: the store cleared, reading the account's saved copy first. Its crawl's event reads fail, so what
    // Home shows comes from the records in the Nook's files; the bodies those pointers need are still fetched. Bob's
    // reply is checked: it opens Home, where older posts wait for a history read the failing crawl never makes.
    cy.intercept({ url: /\/events-stream(\?|$)/ }, { forceNetworkError: true }).as('crawl');
    cy.get('#network-control-saved-switch').filter(':visible').click();
    cy.get('[data-testid="network-control-clear-button"]').filter(':visible').click();
    cy.get('[data-testid="network-control-confirm"]').filter(':visible').click();
    cy.get('[role="dialog"]').should('not.exist');
    savedCopyValue('Files read at start', FIRST_SYNC_TIMEOUT).should(($value) => {
      expect(Number($value.text().replace(/\D/g, '')), 'the Nook’s files read at start').to.be.greaterThan(0);
    });
    savedCopyValue('Files refused').should('have.text', '0');
    goToHomePage();
    expectTimelineContains(NETWORK_TEXTS.bobReply);
    cy.get('@crawl.all').should('have.length.greaterThan', 0);
    logPhase('new device: network on Home from the Nook’s files, with its crawl failing');
  });
});
