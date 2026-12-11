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
  revisitHomeUntil,
  seedLocalNetwork,
  signInToLocalIndex,
} from '../../support/local-index';
import { approvePubkyAuthViaApi, createPostViaApi } from '../../support/seed';
import { HasBackedUp } from '../../support/types/enums';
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

// The device checks the indexer lock every 30 s and, while the Nook holds it, reads the Nook's files again each time
const LOCK_CHECK_MS = 30_000;
// Longer than the 60 s between two scope syncs: a device that indexed would have crawled the circle again by then
const QUIET_MS = 65_000;

/**
 * A scope sync's read: the events of a whole folder (`/pub/social/v1/posts/`). A file opened on demand, as a profile
 * on screen, reads its own path, and a mark check one event (`limit=1`).
 */
const isCrawl = (url: string) => {
  const params = new URL(url).searchParams;
  return params.get('limit') !== '1' && params.getAll('path').some((path) => path.endsWith('/'));
};

// The post page reads the device's view again on each visit; the device reads the Nook's files at each lock check
const REPLY_SHOWN_MS = 120_000;

/** Visits `path` until its visible text holds `text`, as the device loads the Nook's files at its next lock check. */
const revisitUntil = (path: string, text: string, deadline = Date.now() + REPLY_SHOWN_MS): void => {
  cy.visit(path);
  cy.get('[data-cy="single-post-card"]', FIRST_SYNC_TIMEOUT).filter(':visible').should('exist');
  cy.wait(NOOK_SAVED_POLL_MS, { log: false });
  cy.get('body').then(($body) => {
    if ($body.text().includes(text)) return;
    if (Date.now() > deadline) throw new Error(`"${text}" did not show on ${path} in time`);
    revisitUntil(path, text, deadline);
  });
};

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

    // A new device: the store cleared, reading the account's saved copy first. While the Nook holds the indexer lock
    // the device crawls nothing: Home comes from the records in the Nook's files, and only the bodies they point at are
    // fetched.
    const crawls: string[] = [];
    cy.intercept({ url: /\/events-stream(\?|$)/ }, (request) => {
      if (isCrawl(request.url)) crawls.push(request.url);
    });
    cy.get('#network-control-saved-switch').filter(':visible').click();
    cy.get('[data-testid="network-control-clear-button"]').filter(':visible').click();
    cy.get('[data-testid="network-control-confirm"]').filter(':visible').click();
    cy.get('[role="dialog"]').should('not.exist');
    // What the run before the clear read is not the new device's
    cy.then(() => {
      crawls.length = 0;
    });
    savedCopyValue('Files read at start', FIRST_SYNC_TIMEOUT).should(($value) => {
      expect(Number($value.text().replace(/\D/g, '')), 'the Nook’s files read at start').to.be.greaterThan(0);
    });
    savedCopyValue('Files refused').should('have.text', '0');
    goToHomePage();
    // Bob follows the viewer, Carol two hops out: the whole circle, from the Nook's `hot`
    expectTimelineContains(NETWORK_TEXTS.bobNote);
    expectTimelineContains(NETWORK_TEXTS.carolNote);
    cy.get('[data-testid="network-monitor-detail"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('contain.text', 'Your Nook');
    cy.wait(QUIET_MS);
    cy.then(() => expect(crawls, 'circle reads while the Nook keeps the index').to.deep.equal([]));
    logPhase('new device: Home from the Nook’s files, no crawl of its own for a minute');

    // Bob posts mid-session: the Nook reads it and writes its files, and the device's next check of the lock loads it
    const midSession = `${NETWORK_TEXTS.bobNote} mid-session`;
    createPostViaApi(network.bob, midSession).then((post) => {
      nookSaved(network.viewer.id, post);
    });
    logPhase('the Nook saved Bob’s new post');
    cy.wait(LOCK_CHECK_MS);
    revisitHomeUntil('Bob’s new post from the Nook’s files', (text) => text.includes(midSession));
    cy.then(() => expect(crawls, 'circle reads while the Nook keeps the index').to.deep.equal([]));
    logPhase('Bob’s new post on Home from the Nook’s files, still no crawl');
  });

  it('saves the reply of someone outside the circle, pinged by their app, and shows it in the thread', () => {
    // Nobody the viewer follows follows Olga: only her ping tells the viewer's Nook of her reply
    const inboxReply = `Olga by inbox ${Date.now()}`;
    const rootPath = `/post/${network.viewer.id}/${network.posts.viewerRoot.id}`;
    cy.signInWithPubkyRing(network.olga.name, '/home');
    logPhase('signed in as Olga');
    cy.visit(rootPath);
    cy.get('[data-cy="single-post-card"]', FIRST_SYNC_TIMEOUT)
      .filter(':visible')
      .should('contain.text', NETWORK_TEXTS.viewerRoot);
    cy.get('[data-cy="quick-reply"]').filter(':visible').should('have.length', 1).as('quickReply');
    cy.get('@quickReply').find('[data-cy="quick-reply-textarea"]').filter(':visible').click().type(inboxReply);
    cy.intercept('PUT', '**/pub/social/v1/posts/**').as('replyCreated');
    cy.get('@quickReply').find('[data-cy="post-input-action-bar-reply"]').should('not.be.disabled').click();
    cy.wait('@replyCreated').then(({ request, response }) => {
      expect(response?.statusCode, 'the reply written').to.eq(201);
      const postId = /\/posts\/([^/]+)\//.exec(request.url)?.[1];
      expect(postId, 'the reply’s post id').to.be.a('string');
      logPhase('Olga replied in the app, which pinged the viewer');
      nookSaved(network.viewer.id, { authorId: network.olga.id, id: String(postId) });
    });
    logPhase('the viewer’s Nook saved Olga’s reply');
    cy.signOut(HasBackedUp.Yes);

    cy.signInWithPubkyRing(network.viewer.name, '/home');
    revisitUntil(rootPath, inboxReply);
    logPhase('Olga’s reply shows under the viewer’s post');
  });
});
