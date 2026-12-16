import type { CyHttpMessages } from 'cypress/types/net-stubbing';
import { slowCypressDown } from 'cypress-slow-down';
import { waitForServiceWorker } from '../../support/common';
import { revealPostInTimeline } from '../../support/feeds';
import { recordRoutes } from '../../support/routes';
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
import { HasBackedUp } from '../../support/types/enums';

// A reload shows Home from the device's own store, which CI measures at 1 s after the page load; 5 s leaves room for a
// slow runner and still catches a Home that waits for the index to open
const SAME_DEVICE_FEED_TIMEOUT = { timeout: 5_000 };
// A CI cold sign-in lands on Home after 25 s and its first sync ends 12 s later; a later sign-in on a stored index
// lands in 5 s. A new device applies the saved copy on top of that sign-in, so 30 s after landing leaves room for a
// slow runner and still catches a Home that waits for the network
const NEW_DEVICE_FEED_TIMEOUT = { timeout: 30_000 };
// The save follows the first sync by up to the save interval (60 s)
const SAVED_COPY_TIMEOUT = { timeout: 90_000 };
// Past the 12 s the sign-in gives the account's first data: a sign-in that waited on the index would fail
const SLOW_INDEX_MS = 15_000;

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

const EVENT_STREAMS = /\/events-stream(\?|$)/;
const SAVED_COPY_FILES = /\/priv\/app\.pubky\/v1\/index\//;

/** Every read of a homeserver's event stream fails, so only a store or a saved copy can tell who posted what. */
const failEventStreams = () => cy.intercept({ url: EVENT_STREAMS }, { statusCode: 503 });

/**
 * What the index reads from, asked before the app lands on Home, arrives `SLOW_INDEX_MS` late; the routes the app had
 * visited are recorded as each saved copy answer reaches the page. Those asked later go at once, so the answers held
 * back are a few and end well before the test does.
 */
const slowIndexSources = (visited: string[]) => {
  const slow = { routesAtCopyAnswer: [] as string[][] };
  const onHome = () => visited.some((url) => new URL(url).pathname === '/home');
  const hold = (req: CyHttpMessages.IncomingHttpRequest) => {
    if (onHome()) return;
    req.on('response', (res) => {
      res.setDelay(SLOW_INDEX_MS);
    });
  };
  cy.intercept({ url: EVENT_STREAMS }, (req) => {
    hold(req);
  });
  cy.intercept({ method: 'GET', url: SAVED_COPY_FILES }, (req) => {
    hold(req);
    req.on('after:response', () => {
      slow.routesAtCopyAnswer.push([...visited]);
    });
  });
  return slow;
};

/** Event stream reads of `users` from their stream's start, and those that go on from a cursor; one-event checks aside. */
const recordStreamReads = (users: string[]) => {
  const reads = { fromStart: [] as string[], onFromCursor: [] as string[] };
  cy.intercept({ url: EVENT_STREAMS }, (req) => {
    const params = new URL(req.url).searchParams;
    if (params.get('limit') === '1') return;
    for (const user of params.getAll('user')) {
      const [id, cursor] = user.split(':');
      if (!users.includes(id)) continue;
      if (cursor === undefined) reads.fromStart.push(req.url);
      else reads.onFromCursor.push(req.url);
    }
  });
  return reads;
};

/** Home holding posts stays as loaded: what the index brings later and sorts above them waits behind the button. */
const expectHomeShowsNetwork = (options: Partial<Cypress.Timeoutable>) => {
  [NETWORK_TEXTS.viewerRoot, NETWORK_TEXTS.aliceAfterEdit, NETWORK_TEXTS.bobNote].forEach((text) => {
    revealPostInTimeline(text, options);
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
    cy.contains('[data-testid="network-log-entry"]', /Saved copy (updated|folded)/, SAVED_COPY_TIMEOUT).should('exist');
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

  it('signs in on a new device while its index answers after the sign-in deadline', () => {
    signInToLocalIndex(network.viewer);
    cy.signOut(HasBackedUp.Yes);
    logPhase('signed out');

    const visited: string[] = [];
    recordRoutes(visited);
    const slow = slowIndexSources(visited);
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    logPhase('signed in on the new device');
    expectHomeShowsNetwork({ timeout: NEW_DEVICE_FEED_TIMEOUT.timeout + SLOW_INDEX_MS });
    cy.then(() => {
      const pathnames = (urls: string[]) => urls.map((url) => new URL(url).pathname);
      expect(pathnames(visited), 'routes of the sign-in').to.include('/home');
      // Home may show from the reads asked once it opened, before any held answer arrives
      slow.routesAtCopyAnswer.forEach((routes) => {
        expect(pathnames(routes), 'routes when a saved copy answer arrived').to.include('/home');
      });
    });
    logPhase('Home shows the network');
  });

  it('goes on from the saved copy on a new device for the people it covers, never from their stream start', () => {
    signInToLocalIndex(network.viewer);
    cy.signOut(HasBackedUp.Yes);
    logPhase('signed out');

    // Followees and Carol two hops out: the copy holds the runs of all three
    const reads = recordStreamReads([network.alice.id, network.bob.id, network.carol.id]);
    cy.signInWithPubkyRing(network.viewer.name, '/home');
    expectHomeShowsNetwork(NEW_DEVICE_FEED_TIMEOUT);
    openLocalIndexStatus();
    localIndexStat('First sync', FIRST_SYNC_TIMEOUT).should('have.text', 'Done');
    cy.then(() => {
      expect(reads.onFromCursor, 'reads going on from the copy').to.not.be.empty;
      expect(reads.fromStart, 'reads from the stream start').to.deep.equal([]);
    });
  });
});
