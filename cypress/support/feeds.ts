import { inSidebar, isMobile } from './mobile';
import { waitForFeedToLoad } from './posts';

export type FeedFilterGroup = 'reach' | 'sort' | 'content' | 'layout';

// pick a home feed filter (e.g. 'following-reach-toggle') from the left sidebar, or the filters drawer on phones
export const selectFeedFilter = (group: FeedFilterGroup, toggleDataCy: string) => {
  inSidebar('left', () => {
    cy.get(`[data-cy="filter-${group}-radiogroup"]`).filter(':visible').find(`[data-cy="${toggleDataCy}"]`).click();
  });
};

// The feed tab strip scrolls horizontally on phones, so bring a tab into view before using it.
// Phones hide the header and strip on scroll down. Cypress click retries scroll the window, which
// starts that slide again, so pin the bars shown at the top after the tab is in view.
export const getFeedNavigationItem = (selector: string) => {
  const item = cy.get('[data-cy="feed-navigation"]').find(selector);
  if (!isMobile()) return item;

  const visibleItem = item.scrollIntoView();
  cy.scrollTo('top', { ensureScrollable: false });
  return visibleItem;
};

// A click retry calls scrollIntoView on its own. On phones that window scroll toggles the bars,
// so click a control that is already in view without scrolling again.
const clickFeedNavigationControl = (control: Cypress.Chainable<JQuery<HTMLElement>>) =>
  isMobile() ? control.click({ scrollBehavior: false }) : control.click();

export const openCreateFeedDialog = () => {
  clickFeedNavigationControl(getFeedNavigationItem('[data-cy="feed-navigation-create-btn"]').should('be.visible'));
  cy.get('[data-cy="custom-feed-dialog"]').should('be.visible').and('contain.text', 'Create Feed');
};

export const openEditFeedDialog = (feedName: string) => {
  const pencil = `[data-cy="feed-navigation-edit-btn"][aria-label="Edit ${feedName}"]`;
  // Phones only render the pencil on the active tab.
  if (isMobile()) {
    const tab = `[data-cy="feed-navigation-custom-tab"][aria-label="${feedName}"]`;
    clickFeedNavigationControl(getFeedNavigationItem(tab));
    cy.get('[data-cy="feed-navigation"]').find(tab).should('have.attr', 'aria-current', 'page');
  }
  // On a desktop with hover the pencil stays transparent and ignores the pointer until its tab is
  // hovered or holds focus, so reveal it with focus as a keyboard user would.
  cy.get('[data-cy="feed-navigation"]').find(pencil).focus();
  // The pencil is not reached through getFeedNavigationItem, so pin the bars here too.
  if (isMobile()) cy.scrollTo('top', { ensureScrollable: false });
  clickFeedNavigationControl(
    cy.get('[data-cy="feed-navigation"]').find(pencil).filter(':visible').should('have.length', 1),
  );
  cy.get('[data-cy="custom-feed-dialog"]').should('be.visible').and('contain.text', 'Edit Feed');
};

// The selects are item-aligned: the open list puts the current option over the trigger, and
// Radix ignores a pointerup within 10px of the press that opened it. A click on the current
// option is swallowed and the list stays open, so pick the option with the keyboard instead.
export const chooseCustomFeedOption = (select: 'reach' | 'sort' | 'content', label: string) => {
  const trigger = () => cy.get('[data-cy="custom-feed-dialog"]').find(`[data-cy="custom-feed-${select}-select"]`);

  trigger().click();
  cy.get('[data-cy="custom-feed-select-options"]')
    .should('be.visible')
    .find('[data-cy="custom-feed-select-option"]')
    .filter((_, el) => (el.textContent ?? '').trim() === label)
    .should('have.length', 1)
    .focus()
    .type('{enter}');
  cy.get('[data-cy="custom-feed-select-options"]').should('not.exist');
  trigger().should(($trigger) => {
    expect($trigger.text().trim()).to.eq(label);
  });
};

export const addCustomFeedTag = (tag: string) => {
  const label = tag.toLowerCase();
  cy.get('[data-cy="custom-feed-dialog"]').find('[data-cy="add-tag-input"]').type(`${label}{enter}`);
  cy.get('[data-cy="custom-feed-dialog"]').find(`[data-cy="post-tag"][data-tag-label="${label}"]`).should('be.visible');
};

export const removeCustomFeedTag = (tag: string) => {
  const label = tag.toLowerCase();
  cy.get('[data-cy="custom-feed-dialog"]')
    .find(`[data-cy="post-tag"][data-tag-label="${label}"]`)
    .find('[data-cy="post-tag-remove-btn"]')
    .click();
  cy.get('[data-cy="custom-feed-dialog"]').find(`[data-cy="post-tag"][data-tag-label="${label}"]`).should('not.exist');
};

export const saveCustomFeed = () => {
  cy.get('[data-cy="custom-feed-save-btn"]').should('not.be.disabled').click();
  cy.get('[data-cy="custom-feed-dialog"]').should('not.exist');
  cy.location('pathname').should('match', /^\/feed\/.+/);
  waitForFeedToLoad();
};

export const expectFeedTab = (feedName: string) => {
  getFeedNavigationItem(`[data-cy="feed-navigation-custom-tab"][aria-label="${feedName}"]`).should('be.visible');
};

// The home filters persist, and the test before this one leaves Following + Popularity on.
// Reset to All + Recent so the post this test looks for is on the default feed, newest first.
export const resetHomeFeedToAllRecent = () => {
  selectFeedFilter('reach', 'all-reach-toggle');
  waitForFeedToLoad();
  selectFeedFilter('sort', 'recent-sort-toggle');
  waitForFeedToLoad();
};

export const goToHomeFeedTab = () => {
  clickFeedNavigationControl(getFeedNavigationItem('[data-cy="feed-navigation-home-tab"]'));
  cy.location('pathname').should('eq', '/home');
  waitForFeedToLoad();
};

export const expectVisibleReachSelected = (dataCy: string) => {
  inSidebar('left', () => {
    cy.get(`[data-cy="${dataCy}"]`).filter(':visible').should('have.attr', 'data-selected', 'true');
  });
};

export const expectVisibleSortSelected = (dataCy: string) => {
  inSidebar('left', () => {
    cy.get(`[data-cy="${dataCy}"]`).filter(':visible').should('have.attr', 'data-selected', 'true');
  });
};

export const expectVisibleContentSelected = (label: string) => {
  inSidebar('left', () => {
    // The custom feed drawer lists Content last, below the fold of the drawer's scroll container on phones.
    const group = cy.get('[data-cy="filter-content-radiogroup"]');
    (isMobile() ? group.scrollIntoView() : group)
      .filter(':visible')
      .find(`[data-cy="${label.toLowerCase()}-content-toggle"]`)
      .should('have.attr', 'data-selected', 'true');
  });
};

export const expectTimelineContains = (text: string) => {
  cy.contains('[data-cy="timeline-container"] [data-cy="post-card"]', text, { timeout: 30_000 }).should('be.visible');
};

const NEW_POSTS_BUTTON = '[data-cy="new-posts-button"]:visible';

const timelineShows = ($body: JQuery<HTMLElement>, text: string) =>
  $body.find('[data-cy="timeline-container"] [data-cy="post-card"]').text().includes(text);

/**
 * Shows a post published after the feed loaded: a refetch renders it in place, otherwise it waits
 * behind 'See new posts', which this clicks. Waits on the post's text, not its card, because a card
 * mounts with a loading skeleton before its post details arrive.
 */
export const revealPostInTimeline = (text: string) => {
  cy.get('body', { timeout: 30_000 })
    .should(($body) => {
      const revealable = timelineShows($body, text) || $body.find(NEW_POSTS_BUTTON).length > 0;
      expect(revealable, `'${text}' or 'See new posts' in the timeline`).to.equal(true);
    })
    .then(($body) => {
      if (!timelineShows($body, text)) cy.get(NEW_POSTS_BUTTON).click();
    });
  expectTimelineContains(text);
};

export const expectTimelineOmits = (text: string) => {
  cy.get('[data-cy="timeline-container"]', { timeout: 20_000 }).should('not.contain.text', text);
};

export const expectTimelineEmpty = () => {
  cy.get('[data-cy="timeline-container"]', { timeout: 20_000 }).should('contain.text', 'No posts found');
};

const postOrderIndexes = ($cards: JQuery<HTMLElement>, first: string, second: string) => {
  const texts = $cards.toArray().map((el) => el.textContent ?? '');
  return {
    firstIndex: texts.findIndex((text) => text.includes(first)),
    secondIndex: texts.findIndex((text) => text.includes(second)),
  };
};

const expectOrderIndexes = (first: string, second: string, firstIndex: number, secondIndex: number) => {
  expect(firstIndex, `"${first}" index`).to.be.greaterThan(-1);
  expect(secondIndex, `"${second}" index`).to.be.greaterThan(-1);
  expect(firstIndex, `"${first}" before "${second}"`).to.be.lessThan(secondIndex);
};

export const expectPostOrder = (first: string, second: string) => {
  cy.get('[data-cy="timeline-posts"]')
    .find('[data-cy="post-card"]')
    .should(($cards) => {
      const { firstIndex, secondIndex } = postOrderIndexes($cards, first, second);
      expectOrderIndexes(first, second, firstIndex, secondIndex);
    });
};

// Popularity order is computed by Nexus and can lag the tag write. Popularity streams are never
// cached, so every reload fetches a fresh page from Nexus: reload until the order settles.
export const waitForPopularityOrder = (first: string, second: string, reloads = 8) => {
  cy.intercept({ method: 'GET', pathname: '/v1/stream/posts/keys', query: { sorting: 'total_engagement' } }).as(
    'popularityStream',
  );
  const check = (remaining: number) => {
    waitForFeedToLoad();
    // Judge the order only once both cards have rendered, so a page still filling in costs no reload.
    cy.get('[data-cy="timeline-posts"]')
      .find('[data-cy="post-card"]')
      .should(($cards) => {
        const { firstIndex, secondIndex } = postOrderIndexes($cards, first, second);
        expect(firstIndex, `"${first}" index`).to.be.greaterThan(-1);
        expect(secondIndex, `"${second}" index`).to.be.greaterThan(-1);
      })
      .then(($cards) => {
        const { firstIndex, secondIndex } = postOrderIndexes($cards, first, second);
        if (firstIndex < secondIndex) return;
        if (remaining <= 0) {
          expectOrderIndexes(first, second, firstIndex, secondIndex);
          return;
        }
        cy.reload();
        cy.wait('@popularityStream');
        check(remaining - 1);
      });
  };

  check(reloads);
};
