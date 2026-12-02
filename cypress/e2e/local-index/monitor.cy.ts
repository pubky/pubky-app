import { waitForServiceWorker } from '../../support/common';
import { goToSettingsPage, openSettingsSection } from '../../support/header';
import {
  expectAppWithoutNexus,
  FIRST_SYNC_TIMEOUT,
  forbidNexusRequests,
  type LocalNetwork,
  logPhase,
  NETWORK_TEXTS,
  seedLocalNetwork,
} from '../../support/local-index';
import { followUnpublishedKeyViaApi } from '../../support/seed';

const DESKTOP = { name: 'desktop', width: 1280, height: 900 } as const;
const WIDE = { name: 'wide', width: 1920, height: 1080 } as const;
const PHONE = { name: 'phone', width: 380, height: 844 } as const;
const VIEWPORTS = [DESKTOP, WIDE, PHONE] as const;

/**
 * Stream reads the gate lets through before it holds the rest: the seed's own graph and profile, so the sync knows the
 * people it reads. Held reads must be let go well inside the crawler's 30 s deadline.
 */
const LET_THROUGH = 4;
// The panel zooms in for 150 ms, a sheet slides for 300
const PANEL_OPEN_MS = 500;
const SECTIONS = ['overview', 'controls', 'activity', 'missing', 'log', 'advanced'];

const monitorIn = (states: RegExp, options: Partial<Cypress.Timeoutable> = {}) =>
  cy
    .get('[data-testid="network-monitor"]', options)
    .filter(':visible')
    .should('have.length', 1)
    .and('have.attr', 'data-network-state')
    .and('match', states);

const monitor = () => cy.get('[data-testid="network-monitor"]').filter(':visible');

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

const shootMonitor = (viewport: string, state: string) => {
  monitor().screenshot(`monitor-${viewport}-${state}`, { padding: 12 });
  cy.screenshot(`monitor-${viewport}-${state}-screen`, { capture: 'viewport' });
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
      clip: {
        x,
        y,
        width: Math.min(rect.right + pad, Cypress.config('viewportWidth')) - x,
        height: rect.bottom + pad - y,
      },
    });
  });
  cy.screenshot(`${name}-screen`, { capture: 'viewport' });
};

const openPanel = () => {
  monitor().click();
  cy.get('[data-testid="network-summary"]').should('be.visible');
};

const closePanel = () => {
  cy.get('body').type('{esc}');
  cy.get('[data-testid="network-summary"]').should('not.exist');
};

/** The fixed and sticky elements over `target`: none may hide a section's heading or its first line. */
function chromeOver(target: Element): string[] {
  const doc = target.ownerDocument;
  const win = doc.defaultView as Window;
  const box = target.getBoundingClientRect();
  const over: string[] = [];
  doc.querySelectorAll('body *').forEach((element) => {
    if (element === target || element.contains(target) || target.contains(element)) return;
    // The toast list stays fixed over the page between toasts; a toast is not chrome
    if (element.closest('[role="region"][aria-label^="Notifications"]') !== null) return;
    const style = win.getComputedStyle(element);
    if (style.position !== 'fixed' && style.position !== 'sticky') return;
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    // Chrome docked at the bottom, as the phone footer and the new post button, is the app's and covers any page end
    if (rect.top > win.innerHeight / 2) return;
    const overlaps = rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top;
    if (overlaps) over.push(`${element.tagName.toLowerCase()}[data-testid=${element.getAttribute('data-testid')}]`);
  });
  return over;
}

/** The section's heading and the line under it, each in view and under no fixed or sticky chrome. */
const expectSectionClear = (id: string) =>
  cy.get(`#${id}`).then(($section) => {
    const heading = $section[0].querySelector('h2');
    expect(heading, `#${id} has a heading`).not.to.equal(null);
    const line =
      heading?.parentElement?.nextElementSibling ?? heading?.parentElement?.parentElement?.nextElementSibling;
    for (const element of [heading, line]) {
      if (element === null || element === undefined) continue;
      const rect = element.getBoundingClientRect();
      expect(rect.top, `#${id} ${element.tagName} in view`).to.be.at.least(0);
      expect(chromeOver(element), `chrome over #${id} ${element.tagName}`).to.deep.equal([]);
    }
  });

/** Tells the app its page went to the background or came back, as switching tabs does. */
const setHidden = (hidden: boolean) =>
  cy.document().then((doc) => {
    Object.defineProperty(doc, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    doc.dispatchEvent(new Event('visibilitychange'));
  });

/** Every anchor of the section row whole on screen: none cut in half at an edge. */
const expectAnchorsWhole = () =>
  cy
    .get('[data-testid="network-section-nav"]')
    .filter(':visible')
    .then(($nav) => {
      const width = $nav[0].ownerDocument.documentElement.clientWidth;
      $nav[0].querySelectorAll('a').forEach((anchor) => {
        const rect = anchor.getBoundingClientRect();
        expect(rect.left, `${anchor.textContent} starts on screen`).to.be.at.least(0);
        expect(rect.right, `${anchor.textContent} ends on screen`).to.be.at.most(width);
        expect(anchor.scrollWidth, `${anchor.textContent} is not cut`).to.be.at.most(anchor.clientWidth + 1);
      });
    });

describe('local index: the monitor and the Network page', () => {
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

  it('reads with a live monitor and real numbers, answers every action, and leads to the Network page', () => {
    cy.viewport(DESKTOP.width, DESKTOP.height);
    closeGate();
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    logPhase('signed in, on Home');

    // A first read held at the gate: the monitor says how far with real denominators, and its line has moved
    monitorIn(/^reading$/, FIRST_SYNC_TIMEOUT);
    cy.get('[data-testid="network-monitor-detail"]')
      .filter(':visible')
      .invoke('text')
      .should('match', /^\d+ of \d+ (person|people)$/);
    cy.get('[data-testid="network-monitor-progress"]').filter(':visible').should('have.attr', 'data-percent');
    cy.get('[data-testid="network-graph-spark"]')
      .filter(':visible')
      .should(($graph) => {
        expect(Number($graph.attr('data-peak')), 'items per second counted').to.be.greaterThan(0);
      });
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      monitorIn(/^reading$/);
      shootMonitor(name, 'reading');
      openPanel();
      cy.get('[data-testid="network-summary-sentence"]').should('contain.text', 'Reading');
      cy.get('[data-testid="network-summary-reason"]').should('contain.text', 'First read');
      cy.get('[data-testid="network-summary-progress"]').should('be.visible');
      cy.get('[data-testid="network-activity-totals"]')
        .filter(':visible')
        .should('not.contain.text', 'Nothing read yet');
      cy.get('[data-testid="network-activity-rate"]')
        .filter(':visible')
        .invoke('text')
        .should('match', /^\d[\d,.k]* items\/s$/);
      shootPanel(`panel-${name}-reading`);
      closePanel();
    });

    // Every action answers within a moment
    cy.viewport(DESKTOP.width, DESKTOP.height);
    openPanel();
    cy.get('[data-testid="network-summary-pause"]').should('have.attr', 'data-action', 'pause').click();
    cy.get('[data-testid="network-summary"]').should('have.attr', 'data-state', 'paused');
    cy.get('[data-testid="network-summary-reason"]').should('contain.text', 'You paused reading on this device');
    monitorIn(/^paused$/);
    shootPanel('panel-desktop-paused');
    cy.get('[data-testid="network-summary-pause"]').should('have.attr', 'data-action', 'resume').click();
    cy.get('[data-testid="network-summary"]').should('not.have.attr', 'data-state', 'paused');
    cy.get('[data-testid="network-summary-sync"]').click();
    cy.get('[data-testid="network-summary-sync"]').should('contain.text', 'Syncing').and('be.disabled');
    closePanel();

    openGate();
    logPhase('stream reads let through');
    // Up to date: a quiet word and the time of the last sync, still there, still a button
    monitorIn(/^upToDate$/, FIRST_SYNC_TIMEOUT);
    cy.get('[data-testid="network-monitor-detail"]').filter(':visible').should('not.be.empty');
    cy.get('[data-testid="network-monitor-progress"]').should('not.exist');
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      monitorIn(/^upToDate$/);
      shootMonitor(name, 'up-to-date');
      openPanel();
      cy.get('[data-testid="network-summary-sync"]').should('be.enabled');
      shootPanel(`panel-${name}-up-to-date`);
      closePanel();
    });

    // On every page, at both widths
    const pages = [
      '/home',
      `/profile/${network.alice.id}`,
      `/post/${network.viewer.id}/${network.posts.viewerRoot.id}`,
      `/search?q=${encodeURIComponent(NETWORK_TEXTS.bobNote)}`,
      '/settings/account',
    ];
    pages.forEach((path) => {
      cy.visit(path);
      [DESKTOP, PHONE].forEach(({ width, height }) => {
        cy.viewport(width, height);
        monitorIn(/^(upToDate|partial|reading)$/, FIRST_SYNC_TIMEOUT);
      });
    });
    cy.viewport(PHONE.width, PHONE.height);
    cy.visit('/home');
    monitorIn(/^(upToDate|partial)$/, FIRST_SYNC_TIMEOUT);
    cy.screenshot('page-phone-home', { capture: 'viewport' });
    cy.viewport(WIDE.width, WIDE.height);
    cy.screenshot('page-wide-home', { capture: 'viewport' });

    // The summary's link leads to the Network page, whose Activity opens with the same live graph
    cy.viewport(DESKTOP.width, DESKTOP.height);
    openPanel();
    cy.get('[data-testid="network-summary-settings"]').click();
    cy.location('pathname').should('eq', '/settings/network');
    cy.get('[data-testid="network-summary"]').should('not.exist');
    cy.get('#activity [data-testid="network-activity-graph"]')
      .filter(':visible')
      .should('have.attr', 'data-from', 'this');
    cy.get('#activity [data-testid="network-activity-totals"]')
      .filter(':visible')
      .should('not.contain.text', 'Nothing read yet');

    // A sync asked from the page reads, and the graph shows it
    closeGate();
    cy.get('#local-index-sync-btn').filter(':visible').click();
    cy.get('#local-index-sync-btn').filter(':visible').should('contain.text', 'Syncing');
    monitorIn(/^reading$/);
    cy.get('[data-testid="network-activity-now"]').filter(':visible').should('contain.text', 'Reading');
    setChromeHidden(true);
    cy.get('#activity').screenshot('page-desktop-activity-reading');
    setChromeHidden(false);
    openGate();
    monitorIn(/^upToDate$/, FIRST_SYNC_TIMEOUT);

    // Copy diagnostics: status, activity and log as JSON, read back from the clipboard
    cy.get('#network-copy-diagnostics').filter(':visible').click();
    cy.contains('Diagnostics copied').should('be.visible');
    cy.window()
      .then((win) => {
        win.focus();
        return win.navigator.clipboard.readText();
      })
      .then((text) => {
        const diagnostics = JSON.parse(text) as {
          status: { seed: string; reader: string };
          activity: { from: string; totals: { requests: number; events: number; bytes: number } };
          log: Array<{ kind: string }>;
        };
        expect(diagnostics.status.seed, 'the signed-in key').to.equal(network.viewer.id);
        expect(diagnostics.status.reader).to.equal('this');
        expect(diagnostics.activity.from).to.equal('this');
        expect(diagnostics.activity.totals.requests, 'requests counted').to.be.greaterThan(0);
        expect(diagnostics.activity.totals.bytes, 'bytes received').to.be.greaterThan(0);
        expect(diagnostics.log.map(({ kind }) => kind)).to.include('sync.ended');
      });

    // The section row covers nothing and cuts no label, on load and after each anchor
    cy.get('[data-testid="network-advanced-toggle"]').filter(':visible').click();
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      cy.scrollTo('top');
      cy.wait(200);
      expectAnchorsWhole();
      expectSectionClear('overview');
      cy.screenshot(`page-${name}-top`, { capture: 'viewport' });
      SECTIONS.forEach((id) => {
        cy.get('[data-testid="network-section-nav"]').filter(':visible').find(`a[href="#${id}"]`).click();
        cy.location('hash').should('eq', `#${id}`);
        cy.wait(200);
        expectSectionClear(id);
        cy.scrollTo('top');
      });
      setChromeHidden(true);
      cy.screenshot(`page-${name}-whole`, { capture: 'fullPage' });
      SECTIONS.forEach((id) => cy.get(`#${id}`).screenshot(`page-${name}-${id}`));
      setChromeHidden(false);
    });
  });

  it('shows another tab’s reading in a second tab, asks it to sync, and takes over when it goes', () => {
    cy.viewport(DESKTOP.width, DESKTOP.height);
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    cy.visit('/settings/network');
    monitorIn(/^(upToDate|partial)$/, FIRST_SYNC_TIMEOUT);

    // A second tab of the app, as a same-origin frame: same locks, same channel, same store
    cy.document().then((doc) => {
      const frame = doc.createElement('iframe');
      frame.id = 'second-tab';
      frame.src = '/home';
      Object.assign(frame.style, {
        position: 'fixed',
        inset: '0',
        width: '1280px',
        height: '900px',
        zIndex: '9999',
        background: 'black',
      });
      doc.body.appendChild(frame);
    });
    const second = () =>
      cy
        .get('#second-tab', FIRST_SYNC_TIMEOUT)
        .its('0.contentDocument.body')
        .should('not.be.empty')
        .then((body) => cy.wrap(body as HTMLElement));
    second()
      .find('[data-testid="network-monitor"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.attr', 'data-network-state')
      .and('match', /^(upToDate|partial)$/);
    second().find('[data-testid="network-monitor"]').filter(':visible').click();
    second()
      .find('[data-testid="network-summary-reader"]', FIRST_SYNC_TIMEOUT)
      .should('contain.text', 'Another tab on this device is reading');
    second().find('[data-testid="network-summary"]').should('not.have.attr', 'data-state', 'paused');
    second().find('[data-testid="network-activity-graph"]').filter(':visible').should('have.attr', 'data-from', 'tab');
    cy.screenshot('tabs-second-summary', { capture: 'viewport' });

    // Sync now in the second tab: the first one runs it, and both say so
    closeGate();
    second().find('[data-testid="network-summary-sync"]').click();
    second().find('[data-testid="network-summary-sync"]').should('contain.text', 'Syncing');
    cy.get('#second-tab').then(($frame) => {
      $frame[0].style.visibility = 'hidden';
    });
    monitorIn(/^reading$/, FIRST_SYNC_TIMEOUT);
    cy.get('#second-tab').then(($frame) => {
      $frame[0].style.visibility = '';
    });
    second().find('[data-testid="network-summary"]', FIRST_SYNC_TIMEOUT).should('have.attr', 'data-state', 'reading');
    cy.screenshot('tabs-second-reading', { capture: 'viewport' });
    openGate();

    // The first tab goes to the background: the second reads at once
    second()
      .find('[data-testid="network-summary"]', FIRST_SYNC_TIMEOUT)
      .should('not.have.attr', 'data-state', 'reading');
    setHidden(true);
    second().find('[data-testid="network-summary-reader"]', FIRST_SYNC_TIMEOUT).should('not.exist');
    // Back in front while the second reads: the first shows its reading, never paused
    setHidden(false);
    cy.get('#second-tab').then(($frame) => {
      $frame[0].style.visibility = 'hidden';
    });
    cy.get('[data-testid="network-advanced-toggle"]').filter(':visible').click();
    cy.contains('[data-testid="local-index-stats"]', 'Another tab', FIRST_SYNC_TIMEOUT).should('exist');
    monitorIn(/^(upToDate|partial|reading)$/);
    // The reading tab closes: this one reads within moments
    cy.get('#second-tab').then(($frame) => $frame.remove());
    cy.contains('[data-testid="local-index-stats"]', 'This tab', { timeout: 10_000 }).should('exist');
    monitorIn(/^(upToDate|partial|reading)$/);
  });

  it('marks a network with someone it cannot find as partial, names them, and tries again', () => {
    cy.viewport(DESKTOP.width, DESKTOP.height);
    followUnpublishedKeyViaApi(network.viewer);
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    monitorIn(/^partial$/, FIRST_SYNC_TIMEOUT);
    cy.get('[data-testid="network-monitor-detail"]').filter(':visible').should('have.text', '1 unreachable');
    monitor().should('have.attr', 'aria-label', 'Up to date, 1 person unreachable. Open the network summary');
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      monitorIn(/^partial$/);
      shootMonitor(name, 'partial');
      openPanel();
      cy.get('[data-testid="network-summary-sentence"]').should('have.text', 'Up to date, 1 person unreachable');
      cy.get('[data-testid="network-summary-reason"]').should('contain.text', 'Some people could not be read');
      shootPanel(`panel-${name}-partial`);
      closePanel();
    });

    cy.viewport(DESKTOP.width, DESKTOP.height);
    openPanel();
    cy.get('[data-testid="network-summary-retry"]').click();
    cy.get('[data-testid="network-summary-retry"]').should('contain.text', 'Trying again');
    cy.get('[data-testid="network-summary-retry"]', FIRST_SYNC_TIMEOUT).should('contain.text', 'Try again');
    closePanel();

    goToSettingsPage();
    openSettingsSection('network');
    cy.get('[data-testid="network-section-nav"]').filter(':visible').contains('a', 'Missing').click();
    cy.location('hash').should('eq', '#missing');
    expectSectionClear('missing');
    cy.get('[data-testid="network-missing-person"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.length', 1)
      .and('contain.text', 'No record of where their data lives');
    cy.get('[data-testid="network-missing-retry"]').filter(':visible').click();
    cy.get('[data-testid="network-missing-person"]').filter(':visible').should('contain.text', 'Tried');
    setChromeHidden(true);
    cy.get('#missing').screenshot('page-desktop-missing-partial');
    setChromeHidden(false);
  });
});
