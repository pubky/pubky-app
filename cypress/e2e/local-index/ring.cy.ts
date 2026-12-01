import { waitForServiceWorker } from '../../support/common';
import { goToSettingsPage, openSettingsSection } from '../../support/header';
import {
  expectAppWithoutNexus,
  FIRST_SYNC_TIMEOUT,
  forbidNexusRequests,
  type LocalNetwork,
  logPhase,
  seedLocalNetwork,
} from '../../support/local-index';
import { followUnpublishedKeyViaApi } from '../../support/seed';

// Cypress's Chrome window is 1280 wide; a wider viewport is cut off at its right edge in page screenshots
const DESKTOP = { name: 'desktop', width: 1280, height: 900 } as const;
const PHONE = { name: 'phone', width: 390, height: 844 } as const;
const VIEWPORTS = [DESKTOP, PHONE] as const;

/**
 * Stream reads the gate lets through before it holds the rest: the seed's own graph and profile, so the sync knows the
 * people it reads and the ring has a share to draw. Held reads must be let go well inside the crawler's 30 s deadline.
 */
const LET_THROUGH = 4;
// The ring fades in half a second after its state starts, so a short one never flashes
const RING_FADE_MS = 900;
// The panel zooms in for 150 ms
const PANEL_OPEN_MS = 400;
const SECTIONS = ['overview', 'activity', 'missing', 'homeservers', 'log', 'advanced'];

const ringIn = (states: RegExp, options: Partial<Cypress.Timeoutable> = {}) =>
  cy
    .get('[data-testid="network-ring"]', options)
    .filter(':visible')
    .should('have.attr', 'data-network-state')
    .and('match', states);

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

const shootRing = (viewport: string, state: string) => {
  cy.wait(RING_FADE_MS);
  cy.get('[data-testid="network-ring"]').filter(':visible').screenshot(`ring-${viewport}-${state}`, { padding: 16 });
  cy.screenshot(`ring-${viewport}-${state}-screen`, { capture: 'viewport' });
};

/** The panel is positioned on the viewport, so it is cut from a viewport capture around its own box. */
const shootPanel = (name: string) => {
  cy.wait(PANEL_OPEN_MS);
  cy.get('[data-testid="network-summary-panel"]').then(($panel) => {
    const rect = $panel[0].getBoundingClientRect();
    const pad = 16;
    const x = Math.max(0, rect.left - pad);
    const y = Math.max(0, rect.top - pad);
    cy.screenshot(name, {
      capture: 'viewport',
      clip: { x, y, width: rect.right + pad - x, height: rect.bottom + pad - y },
    });
  });
  cy.screenshot(`${name}-screen`, { capture: 'viewport' });
};

const openPanel = () => {
  cy.get('[data-testid="network-ring-button"]').filter(':visible').click();
  cy.get('[data-testid="network-summary"]').should('be.visible');
};

const closePanel = () => {
  cy.get('body').type('{esc}');
  cy.get('[data-testid="network-summary"]').should('not.exist');
};

describe('local index: the ring and the Network page', () => {
  forbidNexusRequests();

  let network: LocalNetwork;
  /** Holds stream reads past the first few while closed, so a sync lasts as long as the screenshots take. */
  const gate = { open: true, passed: 0, held: [] as Array<() => void> };
  const closeGate = () =>
    cy.then(() => {
      Object.assign(gate, { open: false, passed: 0 });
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

  it('reads with a lime ring, goes quiet once up to date, and leads to the Network page', () => {
    cy.viewport(DESKTOP.width, DESKTOP.height);
    closeGate();
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    logPhase('signed in, on Home');

    // The first sync of a device that never read this network: the arc grows around the avatar
    ringIn(/^(starting|reading)$/);
    shootRing('desktop', 'reading');
    openPanel();
    cy.get('[data-testid="network-summary-sentence"]').should('contain.text', 'Reading');
    cy.get('[data-testid="network-summary-progress"]').should('be.visible');
    shootPanel('panel-desktop-reading');
    closePanel();

    cy.viewport(PHONE.width, PHONE.height);
    ringIn(/^(starting|reading)$/);
    shootRing('phone', 'reading');
    openPanel();
    cy.wait(PANEL_OPEN_MS);
    cy.screenshot('panel-phone-reading', { capture: 'viewport' });
    closePanel();

    openGate();
    logPhase('stream reads let through');
    // Up to date: nothing around the avatar at all
    ringIn(/^none$/, FIRST_SYNC_TIMEOUT);
    cy.get('[data-testid="network-ring-button"]').should('not.exist');
    shootRing('phone', 'up-to-date');
    cy.viewport(DESKTOP.width, DESKTOP.height);
    ringIn(/^none$/);
    shootRing('desktop', 'up-to-date');
    logPhase('up to date');

    // A sync someone asked for reads with the ring too, and the summary leads to the Network page
    goToSettingsPage();
    openSettingsSection('network');
    cy.get('[data-testid="network-state"]').filter(':visible').should('contain.text', 'Up to date');
    closeGate();
    cy.get('#local-index-sync-btn').filter(':visible').click();
    ringIn(/^reading$/);
    cy.get('[data-testid="network-activity-now"]').filter(':visible').should('contain.text', 'Reading');
    setChromeHidden(true);
    cy.get('#activity').screenshot('page-desktop-activity-reading');
    setChromeHidden(false);
    cy.wait(RING_FADE_MS);
    openPanel();
    cy.get('[data-testid="network-summary-settings"]').click();
    cy.location('pathname').should('eq', '/settings/network');
    cy.get('[data-testid="network-summary"]').should('not.exist');
    openGate();
    ringIn(/^none$/, FIRST_SYNC_TIMEOUT);

    cy.get('[data-testid="network-log-entry"][data-kind="sync.ended"]').filter(':visible').should('exist');
    cy.get('[data-testid="network-log-entry"][data-kind="homeserver.ok"]').filter(':visible').should('exist');

    // Copy diagnostics: status and log as JSON, with the app's toast, read back from the clipboard
    cy.get('#network-copy-diagnostics').filter(':visible').click();
    cy.contains('Diagnostics copied').should('be.visible');
    cy.window()
      .then((win) => {
        win.focus();
        return win.navigator.clipboard.readText();
      })
      .then((text) => {
        const diagnostics = JSON.parse(text) as {
          status: { seed: string };
          log: Array<{ kind: string }>;
          stats: { people: number } | null;
        };
        expect(diagnostics.status.seed, 'the signed-in key').to.equal(network.viewer.id);
        expect(diagnostics.log.map(({ kind }) => kind)).to.include('sync.ended');
        expect(diagnostics.stats?.people, 'people in the network').to.equal(4);
      });

    // The page in both widths: whole, and each section
    cy.get('[data-testid="network-advanced-toggle"]').filter(':visible').click();
    cy.get('[data-testid="local-index-stats"]').filter(':visible').should('exist');
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      cy.get('[data-testid="network-section-nav"]').filter(':visible').should('have.length', 1);
      // The anchors stay under the header while the page scrolls
      cy.get('#homeservers').scrollIntoView();
      cy.wait(300);
      cy.screenshot(`page-${name}-scrolled`, { capture: 'viewport' });
      setChromeHidden(true);
      cy.scrollTo('top');
      cy.screenshot(`page-${name}-whole`, { capture: 'fullPage' });
      SECTIONS.forEach((id) => cy.get(`#${id}`).screenshot(`page-${name}-${id}`));
      setChromeHidden(false);
    });
  });

  it('marks a network with someone it cannot find as partial, and names them', () => {
    cy.viewport(DESKTOP.width, DESKTOP.height);
    followUnpublishedKeyViaApi(network.viewer);
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    // The sync finds a key no relay holds a record for: up to date, one person unreachable
    goToSettingsPage();
    openSettingsSection('network');
    cy.get('[data-testid="network-section-nav"]').filter(':visible').contains('a', 'Missing').click();
    cy.location('hash').should('eq', '#missing');
    cy.get('#missing').should(($section) => {
      const { top } = $section[0].getBoundingClientRect();
      expect(top, 'the section scrolled into view').to.be.within(0, 400);
    });
    ringIn(/^partial$/, FIRST_SYNC_TIMEOUT);
    cy.get('[data-testid="network-ring-button"]')
      .filter(':visible')
      .should('have.attr', 'aria-label', 'Up to date, 1 person unreachable');
    shootRing('desktop', 'partial');
    openPanel();
    cy.get('[data-testid="network-summary-sentence"]').should('have.text', 'Up to date, 1 person unreachable');
    shootPanel('panel-desktop-partial');
    closePanel();

    cy.get('[data-testid="network-missing-person"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.length', 1)
      .and('contain.text', 'No record of where their data lives');
    cy.get('[data-testid="network-missing-retry"]').filter(':visible').click();
    cy.get('[data-testid="network-missing-person"]').filter(':visible').should('contain.text', 'Tried');
    setChromeHidden(true);
    cy.get('#missing').screenshot('page-desktop-missing-partial');
    setChromeHidden(false);

    cy.viewport(PHONE.width, PHONE.height);
    ringIn(/^partial$/);
    shootRing('phone', 'partial');
    openPanel();
    cy.wait(PANEL_OPEN_MS);
    cy.screenshot('panel-phone-partial', { capture: 'viewport' });
    closePanel();
    setChromeHidden(true);
    cy.get('#missing').screenshot('page-phone-missing-partial');
    setChromeHidden(false);
  });
});
