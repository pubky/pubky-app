import { waitForServiceWorker } from '../../support/common';
import { goToSettingsPage, openSettingsSection } from '../../support/header';
import {
  expectAppWithoutNexus,
  FIRST_SYNC_TIMEOUT,
  forbidNexusRequests,
  type LocalNetwork,
  logPhase,
  NETWORK_TEXTS,
  readLocalIndexDiagnostics,
  seedLocalNetwork,
} from '../../support/local-index';
import { followUnpublishedKeyViaApi } from '../../support/seed';

const DESKTOP = { name: 'desktop', width: 1280, height: 900 } as const;
const WIDE = { name: 'wide', width: 1920, height: 1080 } as const;
const PHONE = { name: 'phone', width: 380, height: 844 } as const;
const VIEWPORTS = [DESKTOP, WIDE, PHONE] as const;

/**
 * Stream reads the gate lets through before it holds the rest: the seed's own graph and activity, so the sync knows the
 * people it reads and stops on its second step. The gate holds until the test lets go, and no step of the test keeps a
 * read held longer than its own shots take: well inside the app's 30 s for a read and Cypress's 60 s for a request.
 */
const LET_THROUGH = 4;
/** A released read's answer reaches the indicator within this. */
const READ_SETTLED_MS = 1500;
// The details zoom in for 150 ms
const DETAILS_OPEN_MS = 500;
// The reading tab syncs every 60 s: its next sync starts within this
const PERIODIC_SYNC_TIMEOUT = { timeout: 90_000 };
const SECTIONS = ['reach', 'history', 'storage', 'saved-copy', 'activity', 'what-works', 'developer'];

const syncIn = (states: RegExp, options: Partial<Cypress.Timeoutable> = {}) =>
  cy
    .get('[data-testid="network-sync"]', options)
    .filter(':visible')
    .should('have.length', 1)
    .and('have.attr', 'data-network-state')
    .and('match', states);

const indicator = () => cy.get('[data-testid="network-sync"]').filter(':visible');

/** Nothing pending looks like loading while nothing reads: no placeholder is left after a moment. */
const expectNothingLoading = (state: string) => {
  cy.wait(2000);
  cy.get('body').should(($body) => {
    expect($body.find('[data-slot="skeleton"]:visible').length, `placeholders while ${state}`).to.equal(0);
  });
};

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

const shootIndicator = (viewport: string, state: string) => {
  indicator().screenshot(`sync-${viewport}-${state}`, { padding: 12 });
  cy.screenshot(`sync-${viewport}-${state}-screen`, { capture: 'viewport' });
};

/** The details are positioned on the viewport, so they are cut from a viewport capture around their own box. */
const shootDetails = (name: string) => {
  cy.wait(DETAILS_OPEN_MS);
  cy.get('[data-testid="network-sync-details"]').then(($details) => {
    const rect = $details[0].getBoundingClientRect();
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

const openDetails = () => {
  indicator().click();
  cy.get('[data-testid="network-sync-details"]').should('be.visible');
  cy.get('[data-testid="network-sync-main"]').should('be.visible');
};

/** Closed as a mouse closes it, so no keyboard focus ring is left on the indicator for the next shot. */
const closeDetails = () => {
  indicator().click();
  cy.get('[data-testid="network-sync-details"]').should('not.exist');
};

/** Opens the list under Show details, then the screen of the row `id`. */
const openRow = (id: string) => {
  cy.get('[data-testid="network-sync-toggle"]').then(($toggle) => {
    if ($toggle.attr('aria-expanded') !== 'true') cy.wrap($toggle).click();
  });
  cy.get(`[data-testid="network-sync-row"][data-row="${id}"]`).click();
  cy.get('[data-testid="network-sync-sub"]').should('have.attr', 'data-page', id);
};

/**
 * On the Network page, with the details open over it: the indicator's name starts with the details' title, the
 * Activity section says that same title, and all three are in the same state, as one status of the reading tab feeds
 * them all.
 */
const expectOneRecord = () => {
  openDetails();
  cy.get('[data-testid="network-sync-title"]')
    .invoke('text')
    .then((title) => {
      indicator()
        .should('have.attr', 'aria-label')
        .and('match', new RegExp(`^${Cypress._.escapeRegExp(title)}\\. `));
      cy.get('#activity [data-testid="network-activity"] [data-testid="network-block"] > b')
        .filter(':visible')
        .first()
        .should('have.text', title);
    });
  cy.get('[data-testid="network-sync-status"]')
    .invoke('attr', 'data-sync-state')
    .then((kind) => {
      indicator().should('have.attr', 'data-sync-state', kind);
      cy.get('#activity [data-testid="network-activity"]')
        .filter(':visible')
        .should('have.attr', 'data-sync-state', kind);
    });
  closeDetails();
};

/** No button anywhere says it is busy: nothing runs that a click asked for. */
const expectNothingBusy = () => cy.get('[aria-busy="true"]').should('not.exist');

/** A toast left from signing in is not the indicator's: shots wait for it to go. */
const noToast = () => cy.get('[data-cy="toast"]', { timeout: 15_000 }).should('not.exist');

/**
 * What the page showed over time, recorded from before the app loads on every full load: each continuous run of the
 * indicator's ring, the state while the feed still shows its loading placeholder, and every change of both.
 */
interface Probe {
  events: string[];
  runs: number[][];
  /** Each stretch of "upToDate" or "partial" over the feed's placeholder, with how long it lasted. */
  overPlaceholder: Array<{ line: string; ms: number }>;
  /** The stretch still under way, as the current page shows it. */
  open: { line: string; since: number } | null;
}

/**
 * How long a page may still show its placeholder under "upToDate" or "partial". The indicator describes the index, so a
 * page that has the index's answer still takes a moment to store and paint it. In CI a full load's placeholder lives
 * 2.1 to 3.4 s, so no stretch over it can be longer while the page works; a page that never loads passes any bound.
 */
const OVER_PLACEHOLDER_MAX_MS = 5000;

const newProbe = (): Probe => ({ events: [], runs: [], overPlaceholder: [], open: null });

function installProbe(win: Window, probe: Probe) {
  const start = Date.now();
  let run: number[] | null = null;
  /** The ring's state: syncing and feed ready each measure their own work, from zero. */
  let kind: string | null = null;
  let last = '';
  const check = () => {
    const doc = win.document;
    const sync = doc.querySelector('[data-testid="network-sync"]');
    const state = sync?.getAttribute('data-network-state') ?? 'none';
    const loading = doc.querySelector('[data-testid="timeline-loading"]') !== null;
    const ring = sync?.querySelector('[data-testid="network-sync-ring"][data-percent]') ?? null;
    if (ring === null) {
      run = null;
    } else {
      const percent = Number(ring.getAttribute('data-percent'));
      const ringKind = ring.getAttribute('data-kind');
      // A sync's second pass counts its steps again from zero, and the ring does not tell the passes apart otherwise
      if (ringKind !== kind || (percent === 0 && run !== null && run[run.length - 1] !== 0)) run = null;
      kind = ringKind;
      if (run === null) {
        run = [];
        probe.runs.push(run);
      }
      if (run[run.length - 1] !== percent) run.push(percent);
    }
    const posts = doc.querySelectorAll('[data-cy="post-card"]').length;
    const key = `${win.location.pathname} ${state} placeholder=${loading} posts=${posts}`;
    if (key === last) return;
    last = key;
    const line = `+${Date.now() - start} ms ${key}`;
    probe.events.push(line);
    const over = loading && (state === 'upToDate' || state === 'partial');
    if (over && probe.open === null) probe.open = { line, since: Date.now() };
    if (!over) close();
  };
  const close = () => {
    if (probe.open === null) return;
    probe.overPlaceholder.push({ line: probe.open.line, ms: Date.now() - probe.open.since });
    probe.open = null;
  };
  // A page left while it still loads ends its stretch there: the next page starts its own.
  win.addEventListener('pagehide', close);
  win.document.addEventListener('DOMContentLoaded', () => {
    new (win as Window & typeof globalThis).MutationObserver(check).observe(win.document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
    });
    check();
  });
}

/**
 * Every run of the ring went only forward, and no state said all is here over a feed still loading for longer than a
 * page takes to paint what the index answered. A stretch still under way is waited for until it passes the bound.
 */
const expectHonestProbe = (probe: Probe, label: string) => {
  // Logged in a step of its own: a failing assertion below would drop a log queued beside it
  cy.then(() => logPhase(`probe ${label}`, probe.events.slice(-40).join(' | ')));
  cy.then(() => {
    probe.runs.forEach((run) => {
      expect(run, `${label}: one sync's progress never goes back`).to.deep.equal([...run].sort((a, b) => a - b));
    });
  });
  cy.wrap(probe, { log: false, timeout: OVER_PLACEHOLDER_MAX_MS + 2000 }).should((p: Probe) => {
    const over = [
      ...p.overPlaceholder,
      ...(p.open === null ? [] : [{ line: p.open.line, ms: Date.now() - p.open.since }]),
    ].filter(({ ms }) => ms > OVER_PLACEHOLDER_MAX_MS);
    expect(
      over,
      `${label}: up to date or partial over the feed's placeholder past ${OVER_PLACEHOLDER_MAX_MS} ms`,
    ).to.deep.equal([]);
    expect(p.open?.line ?? null, `${label}: up to date or partial over the feed's placeholder now`).to.equal(null);
  });
};

/** The phone indicator: a whole touch target in the header row, over nothing, beside the logo and the buttons. */
const expectPhoneTarget = () =>
  cy.get('[data-testid="network-sync"][data-placement="mobile"]').then(($sync) => {
    const box = $sync[0].getBoundingClientRect();
    expect(box.height, 'phone indicator height').to.be.at.least(44);
    expect(box.width, 'phone indicator width').to.be.at.least(44);
    const doc = $sync[0].ownerDocument;
    const others = [
      doc.querySelector('[data-testid="logo"]'),
      doc.querySelector('[data-cy="mobile-header-right-btn"]'),
    ];
    others.forEach((other) => {
      if (other === null) return;
      const rect = other.getBoundingClientRect();
      const overlaps = rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top;
      expect(
        overlaps,
        `phone indicator clear of ${other.getAttribute('data-testid') ?? other.getAttribute('data-cy')}`,
      ).to.equal(false);
    });
  });

/** Tells the app the device went offline or came back, as the browser does. */
const setOffline = (offline: boolean) =>
  cy.window().then((win) => {
    Object.defineProperty(win.navigator, 'onLine', { configurable: true, get: () => !offline });
    win.dispatchEvent(new Event(offline ? 'offline' : 'online'));
  });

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

/** Follows the page's anchor to a section, as a link to it does. */
const goToSection = (id: string) => {
  cy.window().then((win) => {
    win.location.hash = id;
  });
  cy.location('hash').should('eq', `#${id}`);
  cy.wait(200);
};

/** The people count, the same wherever it shows: the Reach section, its chosen option and the details' Reach row. */
const expectOnePeopleCount = () =>
  cy
    .get('#reach [data-testid="network-reach"] [data-testid="network-block"] > b', FIRST_SYNC_TIMEOUT)
    .filter(':visible')
    .first()
    .invoke('text')
    .should('match', /^\d+ (person|people)$/)
    .then((count) => {
      cy.get('#reach button[role="radio"][data-state="checked"]')
        .filter(':visible')
        .then(($radio) => {
          const description = $radio[0].ownerDocument.getElementById($radio.attr('aria-describedby') ?? '');
          expect(description?.textContent, 'the chosen reach').to.equal(count);
        });
      openDetails();
      cy.get('[data-testid="network-sync-toggle"]').click();
      cy.get('[data-testid="network-sync-row"][data-row="reach"] [data-testid="network-sync-row-value"]').should(
        'have.text',
        count,
      );
      closeDetails();
    });

describe('local index: the sync indicator and the Network page', () => {
  forbidNexusRequests();

  let network: LocalNetwork;
  /** Holds stream reads past the first few while closed, so a sync lasts as long as the screenshots take. */
  const gate = { open: true, passed: 0, letThrough: LET_THROUGH, held: [] as Array<() => void> };
  const closeGate = (letThrough = LET_THROUGH) =>
    cy.then(() => {
      Object.assign(gate, { open: false, passed: 0, letThrough });
    });
  const openGate = () =>
    cy.then(() => {
      gate.open = true;
      gate.held.splice(0).forEach((release) => release());
    });
  /** Lets the newest held read answer, as a slow homeserver would, once one is held: the sync reads on and stays held. */
  const pulse = () => {
    cy.wrap(gate, FIRST_SYNC_TIMEOUT).its('held.length').should('be.greaterThan', 0);
    cy.then(() => gate.held[gate.held.length - 1]?.());
    cy.wait(READ_SETTLED_MS);
  };
  /** The indicator and its details while a sync reads, held at the gate. */
  const shootReading = (name: string) => {
    syncIn(/^reading$/);
    indicator().should('have.attr', 'data-sync-state', 'syncing');
    if (name === 'phone') expectPhoneTarget();
    noToast();
    shootIndicator(name, 'reading');
    openDetails();
    cy.get('[data-testid="network-sync-status"]').should('have.attr', 'data-sync-state', 'syncing');
    cy.get('[data-testid="network-sync-title"]').should('have.text', 'Syncing');
    cy.get('[data-testid="network-sync-detail"]').should('have.text', 'Loading your feed…');
    cy.get('[data-testid="network-sync-progress-bar"]').should('contain.text', 'Reading your network');
    cy.get('[data-testid="network-sync-check"]').should('not.exist');
    shootDetails(`details-${name}-reading`);
    closeDetails();
  };
  /** The share of the sync the ring shows now, in percent. */
  const ringNow = () =>
    indicator()
      .find('[data-testid="network-sync-ring"]')
      .invoke('attr', 'data-percent')
      .then((percent) => Number(percent));
  let probe: Probe = newProbe();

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
    probe = newProbe();
    cy.on('window:before:load', (win) => installProbe(win, probe));
    cy.intercept({ url: /\/events-stream(\?|$)/ }, (req) => {
      if (gate.open) return undefined;
      gate.passed += 1;
      if (gate.passed <= gate.letThrough) return undefined;
      return new Promise<void>((release) => {
        const letGo = () => {
          gate.held = gate.held.filter((held) => held !== letGo);
          release();
        };
        gate.held.push(letGo);
      });
    });
  });

  afterEach(() => openGate());

  // The first read stays held at the gate through every width's shots: a held read may wait past the default timeout
  it(
    'syncs with a live indicator, opens its details layer by layer, and matches the Network page',
    {
      defaultCommandTimeout: 180_000,
    },
    () => {
      cy.viewport(DESKTOP.width, DESKTOP.height);
      closeGate();
      cy.signInWithPubkyRing(network.viewer.name, '/home');
      logPhase('signed in, on Home');

      // A first read held at the gate on its second step: the ring shows how far it got, and says so beside it
      syncIn(/^reading$/, FIRST_SYNC_TIMEOUT);
      indicator()
        .should('have.attr', 'data-sync-state', 'syncing')
        .and('have.attr', 'data-placement', 'header')
        .and('have.attr', 'aria-label', 'Syncing. Open sync details');
      indicator().find('[data-testid="network-sync-ring"]').should('have.attr', 'data-kind', 'syncing');
      indicator().find('[data-testid="network-sync-ring"]').should('have.attr', 'data-percent');
      cy.get('[data-testid="network-sync-progress"]')
        .should('have.attr', 'role', 'progressbar')
        .and('have.attr', 'aria-label', 'Reading your network');
      // One read answers, as from a slow homeserver. The first read is shot on the desktop; the other widths shoot the
      // sync a fresh tab runs below, each held only as long as its own shots take
      pulse();
      ringNow().then((percent) => {
        expect(percent, 'a sync held on its way').to.be.lessThan(100);
      });
      shootReading(DESKTOP.name);
      // A sync the interval or a fresh tab brings stays quiet: the first read is the one sync shown at every width
      [WIDE, PHONE].forEach(({ name, width, height }) => {
        cy.viewport(width, height);
        pulse();
        shootReading(name);
      });

      // The page's Activity follows the same read, the ring never full before it ends
      cy.viewport(DESKTOP.width, DESKTOP.height);
      goToSettingsPage();
      openSettingsSection('network');
      syncIn(/^reading$/, FIRST_SYNC_TIMEOUT);
      cy.get('#activity [data-testid="network-activity"]')
        .filter(':visible')
        .should('have.attr', 'data-sync-state', 'syncing');
      cy.get('[data-testid="network-sync-progress"]').should(($bar) => {
        expect(Number($bar.attr('aria-valuenow') ?? 0), 'a sync held on its way').to.be.lessThan(100);
      });
      pulse();
      goToSection('activity');
      setChromeHidden(true);
      cy.get('#activity').screenshot('page-desktop-activity-reading');
      setChromeHidden(false);

      openGate();
      logPhase('stream reads let through');
      syncIn(/^upToDate$/, FIRST_SYNC_TIMEOUT);
      expectNothingBusy();
      cy.visit('/home');
      syncIn(/^upToDate$/, FIRST_SYNC_TIMEOUT);

      // Synced: a full grey ring, no progress, still a button
      cy.viewport(DESKTOP.width, DESKTOP.height);
      indicator()
        .should('have.attr', 'data-sync-state', 'synced')
        .and('have.attr', 'aria-label', 'Synced. Open sync details');
      indicator().find('[data-testid="network-sync-ring"]').should('have.attr', 'data-kind', 'synced');
      cy.get('[data-testid="network-sync-progress"]').should('not.exist');
      VIEWPORTS.forEach(({ name, width, height }) => {
        cy.viewport(width, height);
        syncIn(/^upToDate$/);
        indicator().should('have.attr', 'data-placement', name === 'phone' ? 'mobile' : 'header');
        shootIndicator(name, 'synced');
        openDetails();
        cy.get('[data-testid="network-sync-title"]').should('have.text', 'Synced');
        cy.get('[data-testid="network-sync-detail"]').should('have.text', 'Your feed is up to date.');
        cy.get('[data-testid="network-sync-progress-bar"]').should('not.exist');
        shootDetails(`details-${name}-synced`);
        closeDetails();
      });

      // The details open layer by layer: the list, a row's screen, and Escape or Back steps out one layer at a time
      cy.viewport(DESKTOP.width, DESKTOP.height);
      openDetails();
      cy.get('[data-testid="network-sync-details"]').should('have.attr', 'role', 'region');
      cy.get('[data-testid="network-sync-details-list"]').should('not.be.visible');
      cy.get('[data-testid="network-sync-toggle"]').should('have.text', 'Show details').click();
      cy.get('[data-testid="network-sync-toggle"]').should('have.text', 'Hide details');
      cy.get('[data-testid="network-sync-row"]')
        .then(($rows) => [...$rows].map((row) => row.getAttribute('data-row')))
        .should('deep.equal', SECTIONS);
      shootDetails('details-desktop-list');
      cy.get('[data-testid="network-sync-row"][data-row="reach"]').click();
      cy.get('[data-testid="network-sync-sub"]').should('have.attr', 'data-page', 'reach');
      cy.get('[data-testid="network-sync-sub-title"]').should('have.text', 'Reach');
      cy.get('[data-testid="network-sync-sub"] [data-testid="network-reach"]').should('exist');
      shootDetails('details-desktop-reach');
      cy.get('body').type('{esc}');
      cy.get('[data-testid="network-sync-sub"]').should('not.exist');
      cy.get('[data-testid="network-sync-details-list"]').should('be.visible');
      cy.get('body').type('{esc}');
      cy.get('[data-testid="network-sync-details-list"]').should('not.be.visible');
      cy.get('[data-testid="network-sync-details"]').should('exist');
      cy.get('body').type('{esc}');
      cy.get('[data-testid="network-sync-details"]').should('not.exist');
      openDetails();
      openRow('developer');
      cy.get('[data-testid="network-sync-sub-title"]').should('have.text', 'Developer details');
      cy.get('[data-testid="network-sync-sub"] [data-testid="local-index-stats"]').should('exist');
      cy.get('[data-testid="network-sync-back"]').click();
      cy.get('[data-testid="network-sync-details-list"]').should('be.visible');
      openRow('history');
      cy.get('[data-testid="network-sync-close"]').click();
      cy.get('[data-testid="network-sync-details"]').should('not.exist');

      // Offline: what this device saved, and no check offered
      setOffline(true);
      VIEWPORTS.forEach(({ name, width, height }) => {
        cy.viewport(width, height);
        syncIn(/^offline$/);
        indicator().should('have.attr', 'data-sync-state', 'stale');
        shootIndicator(name, 'offline');
        openDetails();
        cy.get('[data-testid="network-sync-title"]')
          .invoke('text')
          .should('match', /^Last synced .+ ago$/);
        cy.get('[data-testid="network-sync-detail"]').should(
          'have.text',
          'You’re seeing saved posts. Newer posts may be missing.',
        );
        cy.get('[data-testid="network-sync-check"]').should('be.disabled').and('have.text', 'Check now');
        shootDetails(`details-${name}-offline`);
        closeDetails();
      });
      expectNothingLoading('offline');
      setOffline(false);
      expectHonestProbe(probe, 'first read');

      // On every page, at both widths; a page the feed opens never says all is here over its loading placeholder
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
          syncIn(/^(upToDate|partial|reading|starting)$/, FIRST_SYNC_TIMEOUT);
        });
      });
      cy.viewport(PHONE.width, PHONE.height);
      cy.visit('/home');
      syncIn(/^(upToDate|partial)$/, FIRST_SYNC_TIMEOUT);
      // The newest post of the network heads Home; a phone renders only the first few cards
      cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.bobRepost, FIRST_SYNC_TIMEOUT).should('exist');
      expectPhoneTarget();
      cy.screenshot('page-phone-home', { capture: 'viewport' });
      cy.viewport(WIDE.width, WIDE.height);
      cy.screenshot('page-wide-home', { capture: 'viewport' });
      expectHonestProbe(probe, 'pages');

      // The Network page shows the same count and the same state as the details
      cy.viewport(DESKTOP.width, DESKTOP.height);
      goToSettingsPage();
      openSettingsSection('network');
      cy.location('pathname').should('eq', '/settings/network');
      syncIn(/^(upToDate|partial)$/, FIRST_SYNC_TIMEOUT);
      expectOnePeopleCount();
      expectOneRecord();
      // Offline on the page too: one state everywhere
      setOffline(true);
      syncIn(/^offline$/);
      expectOneRecord();
      setOffline(false);
      syncIn(/^(upToDate|partial)$/);
      expectHonestProbe(probe, 'page');

      // Copy diagnostics: status, activity and log as JSON, read back from the clipboard
      readLocalIndexDiagnostics<{
        status: { seed: string; reader: string };
        activity: { from: string; totals: { requests: number; events: number; bytes: number } };
        log: Array<{ kind: string }>;
        stats: { people: number } | null;
      }>().then((diagnostics) => {
        expect(diagnostics.status.seed, 'the signed-in key').to.equal(network.viewer.id);
        expect(diagnostics.status.reader).to.equal('this');
        expect(diagnostics.activity.from).to.equal('this');
        expect(diagnostics.activity.totals.requests, 'requests counted').to.be.greaterThan(0);
        expect(diagnostics.activity.totals.bytes, 'bytes received').to.be.greaterThan(0);
        expect(diagnostics.log.map(({ kind }) => kind)).to.include('sync.ended');
        expect(diagnostics.stats?.people, 'members, you among them').to.equal(4);
      });
      noToast();

      // Every section's anchor lands its heading clear of the header, at every width
      VIEWPORTS.forEach(({ name, width, height }) => {
        cy.viewport(width, height);
        cy.scrollTo('top');
        cy.wait(200);
        cy.screenshot(`page-${name}-top`, { capture: 'viewport' });
        SECTIONS.forEach((id) => {
          goToSection(id);
          expectSectionClear(id);
          cy.scrollTo('top');
        });
        setChromeHidden(true);
        cy.screenshot(`page-${name}-whole`, { capture: 'fullPage' });
        SECTIONS.forEach((id) => cy.get(`#${id}`).screenshot(`page-${name}-${id}`));
        setChromeHidden(false);
      });
    },
  );

  it('shows another tab’s reading in a second tab, asks it to sync, and takes over when it goes', () => {
    cy.viewport(DESKTOP.width, DESKTOP.height);
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    cy.visit('/settings/network');
    syncIn(/^(upToDate|partial)$/, FIRST_SYNC_TIMEOUT);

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
    /** Who reads, as the second tab's developer details say it. */
    const secondReader = () =>
      second()
        .find('[data-page="developer"] [data-testid="local-index-stats"]', FIRST_SYNC_TIMEOUT)
        .contains('dt', /^Who reads$/)
        .next('dd');
    second()
      .find('[data-testid="network-sync"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.attr', 'data-network-state')
      .and('match', /^(upToDate|partial)$/);
    second().find('[data-testid="network-sync"]').filter(':visible').click();
    second().find('[data-testid="network-sync-toggle"]', FIRST_SYNC_TIMEOUT).click();
    second().find('[data-testid="network-sync-row"][data-row="developer"]').click();
    secondReader().should('have.text', 'Another tab');
    cy.screenshot('tabs-second-details', { capture: 'viewport' });

    // Sync now in the second tab, from Sync activity: the first tab runs it, as the homeserver reads it sends show
    const streamReads: string[] = [];
    cy.intercept({ url: /\/events-stream(\?|$)/ }, (req) => {
      streamReads.push(req.url);
    });
    second().find('[data-testid="network-sync-back"]').click();
    second().find('[data-testid="network-sync-row"][data-row="activity"]').click();
    second().find('#local-index-sync-btn').filter(':visible').should('not.be.disabled').click();
    cy.wrap(streamReads, { timeout: 30_000 }).should('have.length.greaterThan', 0);
    second().find('#local-index-sync-btn', FIRST_SYNC_TIMEOUT).filter(':visible').should('contain.text', 'Sync now');
    second().find('[data-testid="network-sync-back"]').click();
    second().find('[data-testid="network-sync-row"][data-row="developer"]').click();

    // The first tab goes to the background while the second waits: the second takes the reading over at once
    setHidden(true);
    secondReader().should('have.text', 'This tab');
    second()
      .find('[data-testid="network-sync"]', FIRST_SYNC_TIMEOUT)
      .should('have.attr', 'data-network-state')
      .and('match', /^(upToDate|partial|reading)$/);
    cy.screenshot('tabs-second-took-over', { capture: 'viewport' });
    // Back in front while the second reads: the first shows the second's state, never paused
    setHidden(false);
    cy.get('#second-tab').then(($frame) => {
      $frame[0].style.visibility = 'hidden';
    });
    cy.contains('[data-testid="local-index-stats"]', 'Another tab', FIRST_SYNC_TIMEOUT).should('exist');
    syncIn(/^(upToDate|partial|reading)$/);
    // The reading tab closes: this one reads within moments
    cy.get('#second-tab').then(($frame) => $frame.remove());
    cy.contains('[data-testid="local-index-stats"]', 'This tab', { timeout: 10_000 }).should('exist');
    syncIn(/^(upToDate|partial|reading)$/);
  });

  it('marks a network with someone it cannot find as delayed, names them, and tries again', () => {
    cy.viewport(DESKTOP.width, DESKTOP.height);
    followUnpublishedKeyViaApi(network.viewer);
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    syncIn(/^partial$/, PERIODIC_SYNC_TIMEOUT);
    indicator()
      .should('have.attr', 'data-sync-state', 'delayed')
      .and('have.attr', 'aria-label', 'Some updates are delayed. Open sync details');
    indicator().find('[data-testid="network-sync-ring"]').should('have.attr', 'data-kind', 'delayed');
    noToast();
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      syncIn(/^partial$/);
      shootIndicator(name, 'delayed');
      openDetails();
      cy.get('[data-testid="network-sync-status"]').should('have.attr', 'data-alert', 'yes');
      cy.get('[data-testid="network-sync-title"]').should('have.text', 'Some updates are delayed');
      // The detail names who, then says when it tries again
      cy.get('[data-testid="network-sync-detail"]')
        .invoke('text')
        .should('match', /^Couldn’t reach .+’s server\./);
      cy.get('[data-testid="network-sync-retry"], [data-testid="network-sync-view-details"]').then(($buttons) => {
        expect($buttons, 'Retry now and View details').to.have.length(2);
        const tops = new Set($buttons.toArray().map((button) => Math.round(button.getBoundingClientRect().top)));
        expect(tops.size, 'the actions sit in one row').to.equal(1);
        if (name === 'phone') {
          $buttons.toArray().forEach((button) => {
            // Layout height: the popover's opening zoom scales the box while it runs
            expect((button as HTMLElement).offsetHeight, 'a whole touch target').to.be.at.least(44);
          });
        }
      });
      shootDetails(`details-${name}-delayed`);
      closeDetails();
    });

    cy.viewport(DESKTOP.width, DESKTOP.height);
    openDetails();
    cy.get('[data-testid="network-sync-retry"]').should('have.text', 'Retry now').click();
    cy.get('[data-testid="network-sync-retry"]', FIRST_SYNC_TIMEOUT).should('have.text', 'Retry now');
    expectNothingBusy();
    // View details: who could not be read, and the way to try them now
    cy.get('[data-testid="network-sync-view-details"]').should('have.text', 'View details').click();
    cy.get('[data-testid="network-sync-sub"]').should('have.attr', 'data-page', 'person');
    cy.get('[data-testid="network-sync-sub-title"]')
      .invoke('text')
      .should('match', /’s updates$/);
    cy.get('[data-testid="network-sync-sub"]').should(
      'contain.text',
      'We couldn’t reach their homeserver. You can still read their saved posts.',
    );
    shootDetails('details-desktop-person');
    cy.get('[data-testid="network-sync-person-retry"]').click();
    cy.get('[data-testid="network-sync-person-retry"]', FIRST_SYNC_TIMEOUT).should('have.text', 'Retry now');
    expectNothingBusy();
    cy.get('[data-testid="network-sync-back"]').click();
    cy.get('[data-testid="network-sync-main"]').should('be.visible');
    closeDetails();

    // The Network page's Activity says the same, with the same way to try again
    goToSettingsPage();
    openSettingsSection('network');
    goToSection('activity');
    expectSectionClear('activity');
    cy.get('#activity [data-testid="network-activity"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.attr', 'data-sync-state', 'delayed');
    cy.get('[data-testid="network-activity-retry"]').filter(':visible').should('have.text', 'Retry now');
    setChromeHidden(true);
    cy.get('#activity').screenshot('page-desktop-activity-delayed');
    setChromeHidden(false);
    expectOneRecord();
    cy.get('[data-testid="network-activity-retry"]').filter(':visible').click();
    cy.get('[data-testid="network-activity-retry"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.text', 'Retry now');
    expectNothingBusy();

    // Below it, who could not be read and why, on a page of their own with a way to try each again
    cy.get('[data-testid="network-missing-open"]').filter(':visible').should('have.text', 'See who and why').click();
    cy.location('pathname').should('eq', '/settings/network/missing');
    cy.get('[data-testid="network-missing-group"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('have.length', 1)
      .and('have.attr', 'data-cause', 'noRecord')
      .and('contain.text', 'No record of where their data lives');
    cy.get('[data-testid="network-missing-person"]').filter(':visible').should('have.length', 1);
    cy.get('[data-testid="network-missing-retry"]').filter(':visible').click();
    cy.get('[data-testid="network-missing-tries"]').filter(':visible').should('contain.text', 'Last looked up');
    expectNothingBusy();
  });
});
