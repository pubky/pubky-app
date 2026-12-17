import { expectTimelineContains } from '../support/feeds';
import { goToHomePage, goToSettingsPage, openSettingsSection } from '../support/header';
import { followIndexed, postIndexed, waitForNexus } from '../support/nexus';
import { createPostViaApi, followUserViaApi, seedUserViaApi } from '../support/seed';
import type { SeededPost, SeededUser } from '../support/types/seed';

const runId = Date.now().toString();
const NAMES = { viewer: `Failover Viewer ${runId}`, alice: `Failover Alice ${runId}` } as const;
const ALICE_TEXT = `failover ${runId} alice`;

// A few failed calls in a row turn Nexus unreachable; each one spends its retries first
const QUESTION_TIMEOUT = { timeout: 90_000 };
// The local index's first read of a two-person network from the stack's homeserver
const LOCAL_READ_TIMEOUT = { timeout: 90_000 };
// Nexus is probed a minute after it turned unreachable, then every 15 s
const RETURN_TIMEOUT = { timeout: 150_000 };

const syncIndicator = () => cy.get('[data-testid="network-sync"]').filter(':visible');

/**
 * Takes Nexus away from the browser mid-session and brings it back, with the stack's Nexus running throughout: every
 * browser request to Nexus and its CDN fails with a network error while `down` holds. The build reads Nexus first
 * and has the local index too, as every build does by default.
 */
describe('read source failover', () => {
  let viewer: SeededUser;
  let alice: SeededUser;
  let post: SeededPost;
  let down = false;

  before(() => {
    seedUserViaApi(NAMES.viewer, { bio: 'Seeded for the failover' }).then((user) => {
      viewer = user;
    });
    seedUserViaApi(NAMES.alice, { bio: 'Seeded for the failover' }).then((user) => {
      alice = user;
    });
    cy.then(() => {
      createPostViaApi(alice, ALICE_TEXT).then((seeded) => {
        post = seeded;
      });
      followUserViaApi(viewer, alice);
    });
    cy.then(() => waitForNexus(postIndexed(post), followIndexed(viewer, alice)));
  });

  beforeEach(() => {
    down = false;
    [Cypress.expose('nexusUrl'), Cypress.expose('cdnUrl')]
      .map((url) => new URL(String(url)).origin)
      .filter((origin, index, origins) => origins.indexOf(origin) === index)
      .forEach((origin) => {
        cy.intercept({ url: new RegExp(`^${Cypress._.escapeRegExp(origin)}/`) }, (req) => {
          if (down) req.reply({ forceNetworkError: true });
          else req.continue();
        });
      });
  });

  it('asks to switch to P2P when Nexus stops answering, reads Home there, and returns to Nexus', () => {
    cy.signInWithPubkyRing(NAMES.viewer);
    expectTimelineContains(ALICE_TEXT);
    // Nexus reads: the local index does nothing and shows no sync indicator
    cy.get('[data-testid="network-sync"]').should('not.exist');

    cy.then(() => {
      down = true;
    });
    cy.contains('[role="dialog"]', 'The Pubky indexer is not answering', QUESTION_TIMEOUT)
      .should('be.visible')
      .and('contain.text', 'Switch to P2P and read your feed from a local index on this device?')
      .and('contain.text', 'takes a few minutes and uses data');
    cy.get('[data-cy="read-source-failover-accept"]').should('contain.text', 'Switch to P2P').click();
    cy.get('[role="dialog"]').should('not.exist');

    // Nothing answers from Nexus now, so Home is the local index's
    cy.contains('[data-cy="timeline-container"] [data-cy="post-card"]', ALICE_TEXT, LOCAL_READ_TIMEOUT).should(
      'be.visible',
    );
    syncIndicator()
      .should('have.length', 1)
      .and('have.attr', 'data-read-reason', 'failover')
      .and('have.attr', 'aria-label')
      .and('contain', 'The Pubky indexer is not answering')
      .and('match', /Open sync details$/);

    cy.then(() => {
      down = false;
    });
    // The picker returns to Nexus by itself, and the indicator goes with the local index
    cy.get('[data-testid="network-sync"]', RETURN_TIMEOUT).should('not.exist');
    expectTimelineContains(ALICE_TEXT);
    cy.get('[role="dialog"]').should('not.exist');

    // The answer stays, and Settings can change it
    goToSettingsPage();
    openSettingsSection('network');
    cy.get('[data-testid="network-read-source-state"]').should('have.text', 'The app reads from the Pubky indexer.');
    cy.get('[data-cy="read-source-use-nexus"]').should('have.attr', 'aria-checked', 'true');
    cy.get('[data-cy="read-source-failover"]').should('have.attr', 'aria-checked', 'true');
    goToHomePage();
  });
});
