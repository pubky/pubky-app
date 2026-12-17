// registers the cy.slowDown and cy.slowDownEnd commands
import 'cypress-slow-down/commands';
import { slowCypressDown } from 'cypress-slow-down';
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

const SECTIONS = ['reach', 'history', 'storage', 'saved-copy', 'activity', 'what-works', 'developer'];

const setFixedChromeHidden = (hidden: boolean) =>
  cy.document().then((doc) => {
    doc.querySelectorAll<HTMLElement>('body *').forEach((element) => {
      if (doc.defaultView?.getComputedStyle(element).position === 'fixed') {
        element.style.visibility = hidden ? 'hidden' : '';
      }
    });
  });

const VIEWPORTS = [
  // Cypress's Chrome window is 1280 wide; a wider viewport is cut off at its right edge in page screenshots
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'phone', width: 390, height: 844 },
] as const;

// The page counts again a few seconds after the index changes, so a figure can lag the fill by that much
const reach = () => cy.get('[data-testid="network-reach"]', FIRST_SYNC_TIMEOUT).filter(':visible');

describe('local index: indexer stats', () => {
  forbidNexusRequests();

  let network: LocalNetwork;

  before(() => {
    slowCypressDown();
    cy.visit('/');
    expectAppWithoutNexus();
    seedLocalNetwork().then((seeded) => {
      network = seeded;
    });
    logPhase('network seeded');
    waitForServiceWorker();
  });

  it('counts the seeded network by hop, and saves how each section of the Network page looks', () => {
    signInToLocalIndex(network.viewer);
    goToSettingsPage();
    openSettingsSection('network');
    cy.location('pathname').should('eq', '/settings/network');
    cy.get('[data-testid="network-sections"]').should('be.visible');

    // The two the viewer follows and Carol whom Alice follows, the viewer not counted; Olga is followed by nobody
    reach()
      .find('[data-testid="network-block"]')
      .first()
      .should('contain.text', '3 people')
      .and('contain.text', 'You follow 2 people.')
      .and('contain.text', 'They follow 1 other person.');
    // The sync's own counters of whom each hop read, beside the count above
    localIndexStat('Users at hop 0').should('have.text', '1');
    localIndexStat('Users at hop 1').should(($value) => {
      expect(Number($value.text()), 'users the viewer follows').to.be.at.least(2);
    });
    localIndexStat('Users at hop 2').should(($value) => {
      expect(Number($value.text()), 'users two hops out').to.be.at.least(1);
    });
    localIndexStat('Homeservers found').should(($value) => {
      expect(Number($value.text()), 'homeservers found').to.be.at.least(1);
    });
    logPhase('stats counted');

    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      cy.get('[data-testid="network-sections"]', FIRST_SYNC_TIMEOUT).filter(':visible').should('have.length', 1);
      // A stitched page or a section scrolled to the top would show the fixed header and tab bar over it
      setFixedChromeHidden(true);
      cy.scrollTo('top');
      cy.screenshot(`stats-${name}-page`, { capture: 'fullPage' });
      SECTIONS.forEach((id) => {
        cy.get(`[data-testid="network-section-${id}"]`).screenshot(`stats-${name}-${id}`);
      });
      setFixedChromeHidden(false);
    });
  });
});
