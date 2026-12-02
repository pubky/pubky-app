import 'cypress-slow-down/commands';
import { slowCypressDown } from 'cypress-slow-down';

// Every screen settles within this
const SETTLE_TIMEOUT = { timeout: 30_000 };

/** Opens `path` and checks that nothing of the local index's notes, gates or What works section renders. */
const walkTo = (path: string) => {
  cy.visit(path);
  cy.get('body', SETTLE_TIMEOUT).should(($body) => {
    expect($body.find('[data-slot="skeleton"]:visible').length, `skeletons left on ${path}`).to.equal(0);
  });
  cy.get('[data-testid="capability-note"]').should('not.exist');
  cy.get('[data-cy="filter-reach-radiogroup"] [aria-disabled="true"]').should('not.exist');
  cy.get('#what-works').should('not.exist');
  cy.get('[data-testid="network-summary-what-works"]').should('not.exist');
};

// With Nexus as the source every feature is as it always was: no note, no disabled reach, the original titles.
describe('capabilities with Nexus', () => {
  before(() => {
    slowCypressDown();
  });

  it('shows no capability note, gate or What works section, and keeps every title', () => {
    cy.onboardAsNewUser(`Nexus Capabilities ${Date.now()}`);
    [
      '/home',
      '/search?q=hello',
      '/search?tags=pubky',
      '/profile',
      '/profile/followers',
      '/profile/friends',
      '/collections',
      '/who-to-follow',
      '/settings/notifications',
      '/settings/network',
    ].forEach(walkTo);

    walkTo('/hot');
    cy.contains('h5', 'Trending posts').should('exist');
    cy.contains('h5', 'Hot tags').should('exist');
    cy.contains('h5', 'Active users').should('exist');
    cy.contains('in your network').should('not.exist');
  });
});
