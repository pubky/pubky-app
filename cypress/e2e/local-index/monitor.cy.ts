import { waitForServiceWorker } from '../../support/common';
import { goToSettingsPage, openSettingsSection } from '../../support/header';
import {
  expectAppWithoutNexus,
  FIRST_SYNC_TIMEOUT,
  forbidNexusRequests,
  type LocalNetwork,
  logPhase,
  NETWORK_TEXTS,
  openDeveloperDetails,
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
/** A released read lands in the second it answers: the monitor counts it once that second is over. */
const SECOND_CLOSED_MS = 1500;
// The panel zooms in for 150 ms, a sheet slides for 300
const PANEL_OPEN_MS = 500;
const SECTIONS = ['what-works', 'overview', 'controls', 'activity', 'missing', 'developer'];

const monitorIn = (states: RegExp, options: Partial<Cypress.Timeoutable> = {}) =>
  cy
    .get('[data-testid="network-monitor"]', options)
    .filter(':visible')
    .should('have.length', 1)
    .and('have.attr', 'data-network-state')
    .and('match', states);

const monitor = () => cy.get('[data-testid="network-monitor"]').filter(':visible');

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

/** The phone's pill shows its word and line whole, in every state: nothing cut to an ellipsis. */
const expectPhoneWhole = () =>
  monitor().within(() => {
    ['network-monitor-word', 'network-monitor-detail'].forEach((id) => {
      cy.get(`[data-testid="${id}"]`).should(($text) => {
        expect($text[0].scrollWidth, `${id} "${$text.text()}" is not cut`).to.be.at.most($text[0].clientWidth);
      });
    });
  });

const shootMonitor = (viewport: string, state: string) => {
  if (viewport === 'phone') expectPhoneWhole();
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

/** Closed as a mouse closes it, so no keyboard focus ring is left on the monitor for the next shot. */
const closePanel = () => {
  cy.get('[data-testid="network-summary-panel"]').then(($panel) => {
    const close = $panel[0].querySelector<HTMLElement>('button:has(> .sr-only)');
    if (close !== null) cy.wrap(close).click();
    else monitor().click();
  });
  cy.get('[data-testid="network-summary"]').should('not.exist');
};

/**
 * On the Network page, with the summary open over it: the monitor's word starts the summary's sentence, the page says
 * that same sentence, and both activity graphs give the same totals, as one record of the reading tab feeds them all.
 */
const expectOneRecord = () => {
  openPanel();
  cy.get('[data-testid="network-summary-sentence"]')
    .invoke('text')
    .then((sentence) => {
      cy.get('[data-testid="network-state"]').filter(':visible').should('have.text', sentence);
      monitor()
        .find('[data-testid="network-monitor-word"]')
        .invoke('text')
        .then((word) => expect(sentence.startsWith(word), `"${sentence}" starts with "${word}"`).to.equal(true));
    });
  cy.get('[data-testid="network-activity-totals"]').should(($totals) => {
    const texts = $totals.toArray().map((element) => element.textContent);
    expect(texts, 'totals in the summary and on the page').to.have.length(2);
    expect(texts[0]).to.equal(texts[1]);
  });
  closePanel();
};

/** No button anywhere says it is busy: nothing runs that a click asked for. */
const expectNothingBusy = () => cy.get('[aria-busy="true"]').should('not.exist');

/** A toast left from signing in is not the monitor's: shots wait for it to go. */
const noToast = () => cy.get('[data-cy="toast"]', { timeout: 15_000 }).should('not.exist');

/**
 * What the page showed over time, recorded from before the app loads on every full load: each continuous run of the
 * monitor's progress line, the state while the feed still shows its loading placeholder, and every change of both.
 */
interface Probe {
  events: string[];
  runs: number[][];
  /** Each stretch of "Up to date" or "Partial" over the feed's placeholder, with how long it lasted. */
  overPlaceholder: Array<{ line: string; ms: number }>;
  /** The stretch still under way, as the current page shows it. */
  open: { line: string; since: number } | null;
}

/**
 * How long a page may still show its placeholder under "Up to date" or "Partial". The monitor describes the index, so a
 * page that has the index's answer still takes a moment to store and paint it. In CI a full load's placeholder lives
 * 2.1 to 3.4 s, so no stretch over it can be longer while the page works; a page that never loads passes any bound.
 */
const OVER_PLACEHOLDER_MAX_MS = 5000;

const newProbe = (): Probe => ({ events: [], runs: [], overPlaceholder: [], open: null });

function installProbe(win: Window, probe: Probe) {
  const start = Date.now();
  let run: number[] | null = null;
  /** A sync's second pass is a step of its own, its bar from zero: a run of its own. */
  let pass: string | null = null;
  let last = '';
  const check = () => {
    const doc = win.document;
    const state = doc.querySelector('[data-testid="network-monitor"]')?.getAttribute('data-network-state') ?? 'none';
    const loading = doc.querySelector('[data-testid="timeline-loading"]') !== null;
    const progress = doc.querySelector('[data-testid="network-monitor-progress"]');
    if (progress === null) {
      run = null;
    } else {
      const percent = Number(progress.getAttribute('data-percent'));
      const again = progress.getAttribute('data-again');
      if (again !== pass) run = null;
      pass = again;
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
 * Every run of the progress line went only forward, and no state said all is here over a feed still loading for longer
 * than a page takes to paint what the index answered. A stretch still under way is waited for until it passes the bound.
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

/** The phone monitor: a whole touch target in the header row, over nothing, beside the logo and the buttons. */
const expectPhoneTarget = () =>
  cy.get('[data-testid="network-monitor"][data-placement="mobile"]').then(($monitor) => {
    const box = $monitor[0].getBoundingClientRect();
    expect(box.height, 'phone monitor height').to.be.at.least(44);
    expect(box.width, 'phone monitor width').to.be.at.least(44);
    const doc = $monitor[0].ownerDocument;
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
        `phone monitor clear of ${other.getAttribute('data-testid') ?? other.getAttribute('data-cy')}`,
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

/**
 * The section row: no label cut; wide, every anchor on screen; on a phone one line under a fade that says more follow,
 * so the first card starts right below it.
 */
const expectAnchorsWhole = (phone: boolean) =>
  cy
    .get('[data-testid="network-section-nav"]')
    .filter(':visible')
    .then(($nav) => {
      const width = $nav[0].ownerDocument.documentElement.clientWidth;
      const anchors = Array.from($nav[0].querySelectorAll('a'));
      anchors.forEach((anchor) => {
        expect(anchor.scrollWidth, `${anchor.textContent} is not cut`).to.be.at.most(anchor.clientWidth + 1);
        if (phone) return;
        const rect = anchor.getBoundingClientRect();
        expect(rect.left, `${anchor.textContent} starts on screen`).to.be.at.least(0);
        expect(rect.right, `${anchor.textContent} ends on screen`).to.be.at.most(width);
      });
      if (!phone) return;
      const tops = new Set(anchors.map((anchor) => Math.round(anchor.getBoundingClientRect().top)));
      expect(tops.size, 'section row lines on a phone').to.equal(1);
      expect($nav[0].querySelector('[data-testid="network-section-nav-fade"]'), 'fade over the row').not.to.equal(null);
    });

/** The people count, the same wherever the page gives it: the figure, the chosen reach and the last sync. */
const expectOnePeopleCount = () =>
  cy
    .get('[data-testid="network-figure-people"]', FIRST_SYNC_TIMEOUT)
    .filter(':visible')
    .invoke('text')
    .then((figure) => {
      const people = Number(figure);
      cy.get('[data-testid="network-control-reach"] button[role="radio"][data-state="checked"]')
        .filter(':visible')
        .then(($radio) => {
          const description = $radio[0].ownerDocument.getElementById($radio.attr('aria-describedby') ?? '');
          expect(description?.textContent, 'the chosen reach').to.match(new RegExp(`^${people} (person|people)$`));
        });
      cy.get('[data-testid="network-activity-last"]')
        .filter(':visible')
        .contains('dt', 'People read')
        .next('dd')
        .invoke('text')
        .should('match', new RegExp(`^${people} (person|people) and you`));
    });

describe('local index: the monitor and the Network page', () => {
  forbidNexusRequests();

  let network: LocalNetwork;
  /** Holds stream reads past the first few while closed, so a sync lasts as long as the screenshots take. */
  const gate = { open: true, passed: 0, letThrough: LET_THROUGH, held: [] as Array<() => void> };
  const closeGate = (letThrough = LET_THROUGH) =>
    cy.then(() => {
      Object.assign(gate, { open: false, passed: 0, letThrough });
    });
  const releaseHeld = () => cy.then(() => gate.held.splice(0).forEach((release) => release()));
  const openGate = () =>
    cy.then(() => {
      gate.open = true;
      gate.held.splice(0).forEach((release) => release());
    });
  /** Lets the newest held read answer, as a slow homeserver would, once one is held: the sync reads on and stays held. */
  const pulse = () => {
    cy.wrap(gate, FIRST_SYNC_TIMEOUT).its('held.length').should('be.greaterThan', 0);
    cy.then(() => gate.held[gate.held.length - 1]?.());
    cy.wait(SECOND_CLOSED_MS);
  };
  /** The monitor and its summary while a sync reads, held at the gate; `why` is the reason the summary gives. */
  const shootReading = (name: string, why: string) => {
    monitorIn(/^reading$/);
    if (name === 'phone') {
      // The phone's pill keeps its word and step; the rate and the graph are the sheet's
      monitor().find('[data-testid="network-monitor-rate"]').should('not.exist');
      expectPhoneTarget();
    } else {
      cy.get('[data-testid="network-monitor-rate"]')
        .filter(':visible')
        .invoke('text')
        .should('match', /^(\d+(\.\d)?|\d[\d.]*k) items?\/s$/)
        .and('not.eq', '0 items/s');
    }
    noToast();
    shootMonitor(name, 'reading');
    openPanel();
    cy.get('[data-testid="network-summary-sentence"]').should('contain.text', 'Reading your network, step');
    cy.get('[data-testid="network-summary-reason"]').should('contain.text', why);
    cy.get('[data-testid="network-summary-stage"]').should('match', ':visible');
    cy.get('[data-testid="network-summary-sync"]')
      .should('contain.text', 'Syncing')
      .and('be.disabled')
      .and('have.attr', 'aria-busy', 'true');
    cy.get('[data-testid="network-activity-totals"]').filter(':visible').should('not.contain.text', 'Nothing read yet');
    cy.get('[data-testid="network-activity-rate"]')
      .filter(':visible')
      .invoke('text')
      .should('match', /^\d[\d,.k]* items?\/s$/);
    shootPanel(`panel-${name}-reading`);
    closePanel();
  };
  /** The bar the monitor shows now, in percent. */
  const barNow = () =>
    cy
      .get('[data-testid="network-monitor-progress"]')
      .filter(':visible')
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

  it('reads with a live monitor and real numbers, answers every action, and leads to the Network page', () => {
    cy.viewport(DESKTOP.width, DESKTOP.height);
    closeGate();
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    logPhase('signed in, on Home');

    // A first read held at the gate on its second step: the step it is on, and its requests out shown as work
    monitorIn(/^reading$/, FIRST_SYNC_TIMEOUT);
    cy.get('[data-testid="network-monitor-detail"]')
      .filter(':visible')
      .invoke('text')
      .should('match', /^Step [23] of 3$/);
    cy.get('[data-testid="network-monitor-progress"]').filter(':visible').should('have.attr', 'data-percent');
    cy.get('[data-testid="network-monitor-rate"]')
      .filter(':visible')
      .invoke('text')
      .should('match', /^\d+ pending$/);
    // One read answers, as from a slow homeserver: the rate counts what it brought. The first read is shot on the
    // desktop; the other widths shoot a sync asked for below, each held only as long as its own shots take
    pulse();
    shootReading(DESKTOP.name, 'First read');

    // Pause answers at once, on every width, and the feed says what holds its posts
    cy.viewport(DESKTOP.width, DESKTOP.height);
    let barBeforePause = 0;
    barNow().then((percent) => {
      barBeforePause = percent;
    });
    openPanel();
    cy.get('[data-testid="network-summary-pause"]').should('have.attr', 'data-action', 'pause').click();
    cy.get('[data-testid="network-summary"]').should('have.attr', 'data-state', 'paused');
    cy.get('[data-testid="network-summary-reason"]').should('contain.text', 'You paused reading on this device');
    // Paused, nothing reads on its own: the reads the pause aborted go, and what a page opens meanwhile is not held
    openGate();
    closePanel();
    cy.get('[data-testid="network-feed-end"][data-kind="arriving"]')
      .filter(':visible')
      .should('contain.text', 'More posts arrive once reading resumes')
      .and('contain.text', 'Paused on this device');
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      monitorIn(/^paused$/);
      shootMonitor(name, 'paused');
      openPanel();
      shootPanel(`panel-${name}-paused`);
      closePanel();
    });
    expectNothingLoading('paused');
    // Resumed, the read goes on from whom it brought current: its bar shows again no lower than it stood
    cy.viewport(DESKTOP.width, DESKTOP.height);
    closeGate(0);
    openPanel();
    cy.get('[data-testid="network-summary-pause"]').should('have.attr', 'data-action', 'resume').click();
    cy.get('[data-testid="network-summary"]').should('not.have.attr', 'data-state', 'paused');
    closePanel();
    monitorIn(/^reading$/, FIRST_SYNC_TIMEOUT);
    barNow().then((percent) => {
      expect(percent, 'the bar after Resume').to.be.at.least(barBeforePause);
    });

    openGate();
    logPhase('stream reads let through');
    monitorIn(/^upToDate$/, FIRST_SYNC_TIMEOUT);
    [WIDE, PHONE].forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      closeGate();
      openPanel();
      cy.get('[data-testid="network-summary-sync"]').click();
      closePanel();
      pulse();
      shootReading(name, 'a sync was asked for');
      openGate();
      monitorIn(/^upToDate$/, FIRST_SYNC_TIMEOUT);
    });

    // Up to date: its own mark and the time of the last sync, still there, still a button
    cy.viewport(DESKTOP.width, DESKTOP.height);
    cy.get('[data-testid="network-monitor-detail"]').filter(':visible').should('not.be.empty');
    cy.get('[data-testid="network-monitor-progress"]').should('not.exist');
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      monitorIn(/^upToDate$/);
      shootMonitor(name, 'up-to-date');
      openPanel();
      cy.get('[data-testid="network-summary-sync"]').should('be.enabled').and('contain.text', 'Sync now');
      shootPanel(`panel-${name}-up-to-date`);
      closePanel();
    });

    // Offline: a ring, what this device has, and no sync offered
    setOffline(true);
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      monitorIn(/^offline$/);
      shootMonitor(name, 'offline');
      openPanel();
      cy.get('[data-testid="network-summary-sync"]').should('be.disabled');
      shootPanel(`panel-${name}-offline`);
      closePanel();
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
        monitorIn(/^(upToDate|partial|reading|starting)$/, FIRST_SYNC_TIMEOUT);
      });
    });
    cy.viewport(PHONE.width, PHONE.height);
    cy.visit('/home');
    monitorIn(/^(upToDate|partial)$/, FIRST_SYNC_TIMEOUT);
    cy.contains('[data-cy="post-card"]', NETWORK_TEXTS.bobNote, FIRST_SYNC_TIMEOUT).should('exist');
    expectPhoneTarget();
    expectPhoneWhole();
    cy.screenshot('page-phone-home', { capture: 'viewport' });
    cy.viewport(WIDE.width, WIDE.height);
    cy.screenshot('page-wide-home', { capture: 'viewport' });
    expectHonestProbe(probe, 'pages');

    // The summary's link leads to the Network page, whose Activity opens with the same live graph
    cy.viewport(DESKTOP.width, DESKTOP.height);
    openPanel();
    cy.get('[data-testid="network-summary-settings"]').click();
    cy.location('pathname').should('eq', '/settings/network');
    openDeveloperDetails();
    cy.get('[data-testid="network-summary"]').should('not.exist');
    cy.get('#activity [data-testid="network-activity-graph"]')
      .filter(':visible')
      .should('have.attr', 'data-from', 'this');
    cy.get('#activity [data-testid="network-activity-totals"]')
      .filter(':visible')
      .should('not.contain.text', 'Nothing read yet');
    expectOnePeopleCount();
    expectOneRecord();
    // The log renders what the sync did, entry by entry
    cy.get('[data-testid="network-log-entry"][data-kind="sync.ended"]').filter(':visible').should('exist');
    cy.get('[data-testid="network-log-entry"][data-kind="homeserver.ok"]').filter(':visible').should('exist');
    // Offline on the page too: one sentence everywhere
    setOffline(true);
    monitorIn(/^offline$/);
    expectOneRecord();
    setOffline(false);
    monitorIn(/^(upToDate|partial)$/);

    // A sync asked from the page reads, by step, with its bar never full before the sync ends
    closeGate();
    cy.get('#local-index-sync-btn').filter(':visible').click();
    cy.get('#local-index-sync-btn').filter(':visible').should('contain.text', 'Syncing');
    monitorIn(/^reading$/);
    cy.get('[data-testid="network-activity-now"]').filter(':visible').should('contain.text', 'Step');
    cy.get('#activity [role="progressbar"]')
      .filter(':visible')
      .should(($bar) => {
        expect(Number($bar.attr('aria-valuenow')), 'a sync held on its way').to.be.lessThan(100);
      });
    pulse();
    setChromeHidden(true);
    cy.get('#activity').screenshot('page-desktop-activity-reading');
    setChromeHidden(false);
    expectOneRecord();

    // Pause while the asked sync runs: it settles at once, and no button keeps spinning beside "Paused"
    openPanel();
    cy.get('[data-testid="network-summary-pause"]').should('have.attr', 'data-action', 'pause').click();
    cy.get('[data-testid="network-summary"]').should('have.attr', 'data-state', 'paused');
    releaseHeld();
    closePanel();
    cy.get('#local-index-sync-btn').filter(':visible').should('contain.text', 'Sync now');
    expectNothingBusy();
    expectOneRecord();
    openGate();
    openPanel();
    cy.get('[data-testid="network-summary-pause"]').should('have.attr', 'data-action', 'resume').click();
    closePanel();
    monitorIn(/^upToDate$/, FIRST_SYNC_TIMEOUT);
    expectNothingBusy();
    expectHonestProbe(probe, 'asked sync');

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
          stats: { people: number } | null;
        };
        expect(diagnostics.status.seed, 'the signed-in key').to.equal(network.viewer.id);
        expect(diagnostics.status.reader).to.equal('this');
        expect(diagnostics.activity.from).to.equal('this');
        expect(diagnostics.activity.totals.requests, 'requests counted').to.be.greaterThan(0);
        expect(diagnostics.activity.totals.bytes, 'bytes received').to.be.greaterThan(0);
        expect(diagnostics.log.map(({ kind }) => kind)).to.include('sync.ended');
        expect(diagnostics.stats?.people, 'members, you among them').to.equal(4);
      });
    noToast();

    // The section row covers nothing and cuts no label, on load and after each anchor; a scrolled page has no bar
    cy.get('[data-testid="network-advanced-toggle"]').filter(':visible').click();
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      cy.scrollTo('top');
      cy.wait(200);
      expectAnchorsWhole(name === 'phone');
      expectSectionClear('overview');
      cy.screenshot(`page-${name}-top`, { capture: 'viewport' });
      cy.get('#log').scrollIntoView();
      cy.wait(200);
      cy.screenshot(`page-${name}-scrolled`, { capture: 'viewport' });
      SECTIONS.forEach((id) => {
        cy.get('[data-testid="network-section-nav"]').filter(':visible').find(`a[href="#${id}"]`).click();
        cy.location('hash').should('eq', `#${id}`);
        cy.wait(200);
        expectSectionClear(id);
        cy.scrollTo('top');
      });
      setChromeHidden(true);
      cy.screenshot(`page-${name}-whole`, { capture: 'fullPage' });
      // A section the reading tab updates changes height as it reports, and the shot of a section taller than the
      // viewport is stitched from several captures: they are taken while nothing reads.
      cy.get('#network-control-pause-switch').filter(':visible').click();
      cy.get('#network-control-pause-switch').filter(':visible').should('have.attr', 'data-state', 'checked');
      SECTIONS.forEach((id) => cy.get(`#${id}`).screenshot(`page-${name}-${id}`));
      cy.get('#network-control-pause-switch').filter(':visible').click();
      cy.get('#network-control-pause-switch').filter(':visible').should('have.attr', 'data-state', 'unchecked');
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
      .should('contain.text', 'Another tab on this device does the reading');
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

    // The first tab goes to the background while the second waits: the second takes the sync over at once and goes on
    // from whom the first brought current, its bar no lower than the first's
    const secondBar = () =>
      second()
        .find('[data-testid="network-monitor-progress"]', FIRST_SYNC_TIMEOUT)
        .filter(':visible')
        .invoke('attr', 'data-percent')
        .then((percent) => Number(percent));
    let barBeforeHandover = 0;
    secondBar().then((percent) => {
      barBeforeHandover = percent;
    });
    setHidden(true);
    second().find('[data-testid="network-summary-reader"]', FIRST_SYNC_TIMEOUT).should('not.exist');
    second().find('[data-testid="network-summary"]').should('have.attr', 'data-state', 'reading');
    secondBar().then((percent) => {
      expect(percent, 'the bar after the handover').to.be.at.least(barBeforeHandover);
    });
    cy.screenshot('tabs-second-took-over', { capture: 'viewport' });
    openGate();
    second()
      .find('[data-testid="network-summary"]', FIRST_SYNC_TIMEOUT)
      .should('not.have.attr', 'data-state', 'reading');
    // Back in front while the second reads: the first shows its reading, never paused
    setHidden(false);
    cy.get('#second-tab').then(($frame) => {
      $frame[0].style.visibility = 'hidden';
    });
    openDeveloperDetails();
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
    cy.get('[data-testid="network-monitor-detail"]').filter(':visible').should('have.text', '1 missing');
    monitor().should('have.attr', 'aria-label', 'Partial, 1 person missing. Open the network summary');
    noToast();
    VIEWPORTS.forEach(({ name, width, height }) => {
      cy.viewport(width, height);
      monitorIn(/^partial$/);
      shootMonitor(name, 'partial');
      openPanel();
      cy.get('[data-testid="network-summary-sentence"]').should('have.text', 'Partial, 1 person missing');
      cy.get('[data-testid="network-summary-reason"]').should('contain.text', 'Some people could not be read');
      // The sentence names who, then a link to the page of who and why follows it
      cy.get('[data-testid="network-summary-missing"]')
        .invoke('text')
        .should('match', /^Could not read .+\.\s*See who and why$/);
      cy.get('[data-testid="network-summary-actions"] button').then(($buttons) => {
        const tops = new Set($buttons.toArray().map((button) => Math.round(button.getBoundingClientRect().top)));
        expect(tops.size, 'the actions sit in one row').to.equal(1);
        if (name === 'phone') {
          $buttons.toArray().forEach((button) => {
            expect(button.getBoundingClientRect().height, 'a whole touch target').to.be.at.least(44);
          });
        }
      });
      shootPanel(`panel-${name}-partial`);
      closePanel();
    });

    cy.viewport(DESKTOP.width, DESKTOP.height);
    openPanel();
    cy.get('[data-testid="network-summary-retry"]').should('have.attr', 'aria-label', 'Retry 1 person').click();
    cy.get('[data-testid="network-summary-retry"]', FIRST_SYNC_TIMEOUT).should('have.text', 'Retry');
    expectNothingBusy();
    closePanel();

    goToSettingsPage();
    openSettingsSection('network');
    cy.get('[data-testid="network-section-nav"]').filter(':visible').contains('a', 'Missing').click();
    cy.location('hash').should('eq', '#missing');
    expectSectionClear('missing');
    cy.get('[data-testid="network-missing"]', FIRST_SYNC_TIMEOUT).should('contain.text', '1 person could not be read');
    setChromeHidden(true);
    cy.get('#missing').screenshot('page-desktop-missing-partial');
    setChromeHidden(false);
    expectOneRecord();
    cy.get('[data-testid="network-missing-open"]').filter(':visible').click();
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
