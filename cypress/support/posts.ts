// import { CheckIndexed } from '../support/types/enums';

import { isMobile } from './mobile';
import { expectV1PostWrite } from './nexus';
import { CheckForNewPosts, WaitForNewPosts } from './types/enums';

export const MAX_POST_LENGTH = 2000;

/**
 * Post or Reply type for delete operations
 */
export enum PostOrReply {
  Post = 0,
  Reply = 1,
}

// // verify that a post in the feed has the expected content, post is located by index
export const postInFeedContentEq = (postContent: string, idx: number) => {
  cy.get('[data-cy="timeline-posts"]')
    .find('[data-cy="post-card"]')
    .should(($posts) => {
      expect($posts.length).to.be.greaterThan(idx);

      const postText = $posts.eq(idx).find('[data-cy="post-text"]').text();
      expect(postText).to.eq(postContent);
    });
};

export const latestPostInFeedContentEq = (postContent: string) => {
  postInFeedContentEq(postContent, 0);
};

export const createQuickPost = (postContent: string, tags?: string[], expectedPostLength?: number) => {
  cy.get('[data-cy="home-post-input"]')
    .should('be.visible')
    .within(() => {
      // input post content within quick post area
      cy.get('textarea').should('have.value', '').type(postContent);

      // Add tags if provided
      if (tags) {
        // Click the add tag button to show the input
        cy.get('[data-cy="post-tag-add-button"]').click();

        tags.forEach((tag) => {
          cy.get('[data-cy="add-tag-input"]').type(`${tag}{enter}`);
        });
      }

      // verify displayed content length: the counter measures UTF-16 units, the same
      // length the limit enforces, so an emoji counts as two (#2564)
      cy.get('[data-cy="post-header-character-count"]').then((counter) => {
        expectedPostLength
          ? expect(counter.text()).to.eq(`${expectedPostLength}/${MAX_POST_LENGTH}`)
          : expect(counter.text()).to.eq(`${postContent.length}/${MAX_POST_LENGTH}`);
      });

      cy.intercept('PUT', '**/pub/social/v1/posts/**').as('postCreated');
      // submit the post
      cy.get('[data-cy="post-input-action-bar-post"]').click();
      cy.wait('@postCreated').then(expectV1PostWrite);
      // verify textarea is empty
      cy.get('textarea').should('have.value', '');
    });
};

export const createQuickPostWithImage = (postContent: string) => {
  cy.get('[data-cy="home-post-input"]')
    .should('be.visible')
    .within(() => {
      cy.get('textarea').click();
      addImage();
      cy.get('textarea').type(postContent);
      cy.get('[data-cy="post-header-character-count"]').then((counter) => {
        expect(counter.text()).to.eq(`${postContent.length}/${MAX_POST_LENGTH}`);
      });
      cy.intercept('PUT', '**/pub/social/v1/posts/**').as('postCreated');
      cy.get('[data-cy="post-input-action-bar-post"]').click();
      cy.wait('@postCreated').then(expectV1PostWrite);
      cy.get('textarea').should('have.value', '');
    });
};

export const createQuickPostWithMention = (mentionUsername: string) => {
  cy.get('[data-cy="home-post-input"]')
    .should('be.visible')
    .within(() => {
      cy.get('textarea').should('have.value', '').type('Hey ');
      cy.get('textarea').type(`@${mentionUsername}`);
    });

  // MentionPopover portals to document.body to escape clipping ancestors, so it is
  // not a descendant of home-post-input and must be queried outside `.within()`.
  cy.get('[data-cy="mention-popover"]').should('be.visible').contains(mentionUsername).click();

  cy.get('[data-cy="home-post-input"]').within(() => {
    cy.intercept('PUT', '**/pub/social/v1/posts/**').as('postCreated');
    cy.get('[data-cy="post-input-action-bar-post"]').click();
    cy.wait('@postCreated').then(expectV1PostWrite);
    cy.get('textarea').should('have.value', '');
  });
};

export const createPostFromDialog = (postContent: string, expectedPostLength?: number) => {
  // click button to display new post dialog
  cy.get('[data-cy="new-post-btn"]').click();

  // verify dialog is displayed
  cy.get('[data-cy="dialog-content"]')
    .should('be.visible')
    .find('h2')
    .should('contain.text', 'New Post')
    .get('[data-cy="new-post-input"]')
    .within(() => {
      // input post content
      cy.get('textarea').should('have.value', '').get('textarea').type(postContent);

      // verify displayed content length
      cy.get('[data-cy="post-header-character-count"]').then((counter) => {
        expectedPostLength
          ? expect(counter.text()).to.eq(`${expectedPostLength}/${MAX_POST_LENGTH}`)
          : expect(counter.text()).to.eq(`${postContent.length}/${MAX_POST_LENGTH}`);
      });

      cy.intercept('PUT', '**/pub/social/v1/posts/**').as('postCreated');
      // submit
      cy.get('[data-cy="post-input-action-bar-post"]').click();
      cy.wait('@postCreated').then(expectV1PostWrite);
    });
  // verify dialog is closed
  cy.get('[data-cy="dialog-content"]').should('not.exist');
};

const ARTICLE_TITLE_INPUT = '[data-cy="article-title-input"]';
const ARTICLE_MARKDOWN_TEXTAREA = '[data-testid="markdown-textarea"]';
const ARTICLE_MARKDOWN_MODE_BUTTON = 'button[aria-label="Markdown"]';
// Create and edit both label this control "Publish Article". The action bar
// builds data-cy from that full label: post-input-action-bar-publish-article.
const ARTICLE_SUBMIT_BUTTON = '[data-cy="post-input-action-bar-publish-article"]';
const ARTICLE_ADD_BUTTON = '[data-cy="post-input-action-bar-add-article"]';
const ARTICLE_HEADER_TAB = '[data-cy="article-composer-tab-header"]';
const ARTICLE_TITLE_TAB = '[data-cy="article-composer-tab-title"]';
const ARTICLE_CONTENT_TAB = '[data-cy="article-composer-tab-content"]';
// Cover picker only. It is the file input in the Header tab. The markdown toolbar
// mounts its own inputs (markdown-image-input, markdown-video-input,
// markdown-audio-input, markdown-pdf-input) inside the Content panel.
const ARTICLE_COVER_FILE_INPUT = '[data-testid="article-composer-panel-header"] input[type="file"]';
const ARTICLE_FIELD_DEBOUNCE_MS = 600;
const APP_DB_NAME = 'franky';
const DRAFTS_MENU_BUTTON = '[data-cy="post-input-action-bar-drafts"]';
const DRAFTS_DELETE_BUTTON = '[data-cy="drafts-menu-delete"]';
const DIALOG_SAVE_DRAFT_SAVE = '[data-cy="dialog-save-draft-save"]';
const DIALOG_SAVE_DRAFT_DISCARD = '[data-cy="dialog-save-draft-discard"]';

// Phones put the title on its own composer tab; desktop shows it above the tabs.
export const showArticleTitle = () => {
  if (isMobile()) cy.get(ARTICLE_TITLE_TAB).should('be.visible').click();
  cy.get(ARTICLE_TITLE_INPUT).should('be.visible');
};

const showArticleContent = () => {
  if (isMobile()) cy.get(ARTICLE_CONTENT_TAB).should('be.visible').click();
};

export const switchToArticleMode = () => {
  cy.get(ARTICLE_ADD_BUTTON).should('be.visible').click();
  showArticleTitle();
  cy.get('.mdxeditor-root-contenteditable').should('exist');
};

const setArticleBody = (body: string) => {
  cy.get(ARTICLE_MARKDOWN_MODE_BUTTON).scrollIntoView().click();
  cy.get(ARTICLE_MARKDOWN_TEXTAREA).filter(':visible').should('be.visible').clear().type(body, { delay: 0 });
  cy.get(ARTICLE_MARKDOWN_TEXTAREA).filter(':visible').should('have.value', body);
};

const showArticleHeader = () => {
  // The cover preview and its remove control live on the Header tab. Inactive
  // panels stay mounted, so the file input exists while Content is showing, but
  // opening an edit does not switch to Header on its own.
  cy.get(ARTICLE_HEADER_TAB).should('be.visible').click();
};

const addArticleCover = (fileName = 'mustache-you.png') => {
  const imagePath = Cypress.config('fixturesFolder') + `/${fileName}`;
  cy.get(ARTICLE_COVER_FILE_INPUT).should('have.length', 1).selectFile(imagePath, { force: true });
};

export const fillArticleFields = ({
  title,
  body,
  imageAction,
}: {
  title?: string;
  body?: string;
  imageAction?: { action: 'add' } | { action: 'replace' } | { action: 'remove' };
}) => {
  if (title !== undefined) {
    showArticleTitle();
    cy.get(ARTICLE_TITLE_INPUT).clear().type(title, { delay: 0 });
  }

  if (body !== undefined) {
    showArticleContent();
    // Markdown mode uses a real textarea. delay: 0 types the full body before the
    // 500ms onChange debounce; we then wait so React state has the complete text.
    setArticleBody(body);
  }

  if (title !== undefined || body !== undefined) {
    // usePostInput debounces article title and body changes by 500ms
    cy.wait(ARTICLE_FIELD_DEBOUNCE_MS);
  }

  if (imageAction) {
    showArticleHeader();
  }

  if (imageAction?.action === 'add') {
    addArticleCover();
    // Remove image is centred on the preview, so assert the cover frame.
    cy.get('[data-testid="article-cover"]').should('be.visible').find('img[alt="Image preview"]').should('exist');
  }

  if (imageAction?.action === 'replace' || imageAction?.action === 'remove') {
    cy.get('[data-cy="post-input-attachment-remove"]').should('be.visible').click();
    cy.get('img[alt="Image preview"]').should('not.exist');
    if (imageAction.action === 'replace') {
      addArticleCover('mustache-edit.png');
      cy.get('[data-testid="article-cover"]').should('be.visible').find('img[alt="Image preview"]').should('exist');
    }
  }
};

export const createQuickArticle = (title: string, body: string, withImage = false) => {
  cy.get('[data-cy="home-post-input"]')
    .should('be.visible')
    .within(() => {
      cy.get('textarea').click();
      switchToArticleMode();
      fillArticleFields({ title, body, imageAction: withImage ? { action: 'add' } : undefined });
      cy.intercept('PUT', '**/pub/social/v1/posts/**').as('articleCreated');
      cy.get(ARTICLE_SUBMIT_BUTTON).should('not.be.disabled').click();
      cy.wait('@articleCreated').then(expectV1PostWrite);
    });
};

export const createArticleFromDialog = (title: string, body: string) => {
  cy.get('[data-cy="new-post-btn"]').click();

  cy.get('[data-cy="dialog-content"]').should('be.visible').find('h2').should('contain.text', 'New Post');

  cy.get('[data-cy="new-post-input"]').within(() => {
    switchToArticleMode();
    fillArticleFields({ title, body });
    cy.intercept('PUT', '**/pub/social/v1/posts/**').as('articleCreated');
    cy.get(ARTICLE_SUBMIT_BUTTON).should('not.be.disabled').click();
    cy.wait('@articleCreated').then(expectV1PostWrite);
  });

  cy.get('[data-cy="dialog-content"]').should('not.exist');
};

export const articleInFeedEq = (
  title: string,
  body: string,
  checkForNewPosts = CheckForNewPosts.No,
  waitForNewPosts = WaitForNewPosts.No,
) => {
  cy.findFirstPostInFeedFiltered(title, checkForNewPosts, waitForNewPosts).within(() => {
    cy.contains(title).should('be.visible');
    cy.get('[data-cy="post-text"]').should('contain.text', body);
  });
};

export const editArticle = ({
  newTitle,
  newBody,
  filterText,
  postIdx = 0,
  imageAction,
}: {
  newTitle?: string;
  newBody?: string;
  filterText?: string;
  postIdx?: number;
  imageAction?: { action: 'replace' } | { action: 'remove' };
}) => {
  cy.findPostInFeed(postIdx, filterText, CheckForNewPosts.Yes).within(() => {
    cy.get('[data-cy="post-more-btn"]').should('be.visible').click();
  });

  cy.get('[data-cy="post-menu-action-edit"]').should('be.visible').click();

  cy.get('[data-cy="dialog-content"]').should('be.visible').and('contain.text', 'Edit Article');

  cy.get('[data-cy="edit-post-input"]')
    .should('be.visible')
    .within(() => {
      showArticleTitle();
      cy.get('.mdxeditor-root-contenteditable').should('exist');

      fillArticleFields({ title: newTitle, body: newBody, imageAction });

      if (imageAction) {
        cy.intercept('PUT', '**/pub/social/v1/posts/**').as('articleEdited');
      }

      cy.get(ARTICLE_SUBMIT_BUTTON).should('not.be.disabled').click();
    });

  if (imageAction) {
    cy.wait('@articleEdited').its('response.statusCode').should('be.oneOf', [200, 201, 204]);
  }

  cy.get('[data-cy="edit-post-input"]').should('not.exist');
};

// reply to any post in the feed that contains the filterText by index
export const replyToPost = ({
  replyContent,
  filterText,
  postIdx = 0,
}: {
  replyContent: string;
  filterText?: string;
  postIdx?: number;
}) => {
  cy.findPostInFeed(postIdx, filterText, CheckForNewPosts.Yes).within(() => {
    cy.get('[data-cy="post-reply-btn"]').click();
  });

  // Wait for dialog to open and type reply
  cy.get('[data-cy="reply-post-input"]').should('be.visible');
  cy.get('[data-cy="reply-post-input"]').within(() => {
    cy.get('textarea').should('have.value', '').type(replyContent);
    cy.intercept('PUT', '**/pub/social/v1/posts/**').as('replyCreated');
    cy.get('[data-cy="post-input-action-bar-reply"]').click();
    cy.wait('@replyCreated').then(expectV1PostWrite);
  });

  // Wait for dialog to close
  cy.get('[data-cy="reply-post-input"]').should('not.exist');
};

// repost any post in the feed that contains the filterText by index
export const repostPost = ({
  repostContent,
  filterText,
  postIdx = 0,
}: {
  repostContent?: string;
  filterText?: string;
  postIdx?: number;
} = {}) => {
  cy.findPostInFeed(postIdx, filterText, CheckForNewPosts.Yes).within(() => {
    cy.get('[data-cy="post-repost-btn"]').click();
  });

  // Wait for dialog to open
  cy.get('[data-cy="repost-post-input"]').should('be.visible');
  cy.get('[data-cy="repost-post-input"]').within(() => {
    // Optionally type repost content
    if (repostContent) {
      cy.get('textarea').should('have.value', '').type(repostContent);
    }
    cy.intercept('PUT', '**/pub/social/v1/posts/**').as('repostCreated');
    // Submit the repost
    cy.get('[data-cy="post-input-action-bar-repost"]').click();
    cy.wait('@repostCreated').then(expectV1PostWrite);
  });

  // Wait for dialog to close
  cy.get('[data-cy="repost-post-input"]').should('not.exist');
};

// tag a post by clicking the add button, typing the tag, and pressing Enter
export const fastTagPost = (tags: string[]) => {
  // Click the add tag button to show the input
  cy.get('[data-cy="post-tag-add-button"]').first().click();
  cy.intercept('PUT', '**/pub/social/v1/tags/**').as('putTag');
  tags.forEach((tag) => {
    cy.get('[data-cy="add-tag-input"]').first().type(`${tag}{enter}`);
    cy.wait('@putTag').its('response.statusCode').should('eq', 201);
  });
};

// tag a post in feed with any number of tags, finding the post by its content
export const fastTagPostInFeed = (tags: string[], postContent: string) => {
  cy.findFirstPostInFeedFiltered(postContent).within(() => {
    fastTagPost(tags);
  });
};

// edit any post in the feed that contains the filterText by index
export const editPost = ({
  newPostContent,
  filterText,
  postIdx = 0,
  type = PostOrReply.Post,
  imageAction,
}: {
  newPostContent?: string;
  filterText?: string;
  postIdx?: number;
  type?: PostOrReply;
  imageAction?: { action: 'replace' } | { action: 'remove' };
}) => {
  cy.findPostInFeed(postIdx, filterText, CheckForNewPosts.Yes).within(() => {
    cy.get('[data-cy="post-more-btn"]').eq(type).should('be.visible').click();
  });

  cy.get('[data-cy="post-menu-action-edit"]').should('be.visible').click();

  cy.get('[data-cy="edit-post-input"]')
    .should('be.visible')
    .within(() => {
      if (newPostContent !== undefined) {
        cy.get('textarea').clear().type(newPostContent);
      }

      if (imageAction) {
        cy.get('[data-cy="post-input-attachment-remove"]').should('be.visible').click();
        cy.get('img[alt="Image preview"]').should('not.exist');
        if (imageAction.action === 'replace') {
          addImage('mustache-edit.png');
          cy.get('img[alt="Image preview"]').should('be.visible');
        }
        cy.intercept('PUT', '**/pub/social/v1/posts/**').as('postEdited');
      }

      cy.get('[data-cy="post-input-action-bar-edit"]').click();
    });

  if (imageAction) {
    cy.wait('@postEdited').its('response.statusCode').should('be.oneOf', [200, 201, 204]);
  }

  cy.get('[data-cy="edit-post-input"]').should('not.exist');
};

// delete any post or reply in the feed that contains the filterText by index
// type: PostOrReply.Post (0) for original post, PostOrReply.Reply (1) for reply
export const deletePost = ({
  filterText,
  postIdx = 0,
  type = PostOrReply.Post,
}: {
  filterText?: string;
  postIdx?: number;
  type?: PostOrReply;
}) => {
  // find post or reply and click more menu button
  // use type enum value (0 for post, 1 for reply) to select the correct menu button
  cy.findPostInFeed(postIdx, filterText, CheckForNewPosts.Yes).within(() => {
    cy.get('[data-cy="post-more-btn"]').eq(type).should('be.visible').click();
  });

  // click delete menu item
  cy.get('[data-cy="post-menu-action-delete"]').should('be.visible').click();

  // confirm deletion in dialog
  cy.get('[data-cy="dialog-content"]')
    .should('be.visible')
    .within(() => {
      cy.get('[data-cy="dialog-confirm-delete-btn"]').click();
    });
  cy.get('[data-cy="dialog-content"]').should('not.exist');
};

export const checkPostIsAtIndexInFeed = (postContent: string, index: number, repostContent?: string) => {
  cy.get('[data-cy="timeline-posts"]')
    .find('[data-cy="post-card"]')
    .should(($posts) => {
      expect($posts.length).to.be.greaterThan(index);

      const postText = $posts.eq(index).find('[data-cy="post-text"]').first().text();
      expect(postText).to.eq(postContent);

      if (repostContent) {
        const repostText = $posts.eq(index).find('[data-cy="post-text"]').eq(1).text();
        expect(repostText).to.eq(repostContent);
      }
    });
};

// wait for feed timeline to not show placeholder text
// Scopes checks to the main feed container only so sidebar/drawer content (e.g. "Loading posts...", "No posts found") does not affect readiness.
export const waitForFeedToLoad = () => {
  const checkTimelineRecursively = (attempts: number, firstCheck: boolean = true) => {
    if (attempts <= 0)
      assert(false, "Timeline still shows either no posts, 'No posts found' or 'Loading...' after 10 seconds");

    cy.get('body').then(($body) => {
      const $feed = $body.find('[data-cy="timeline-container"]');
      if ($feed.length === 0) {
        firstCheck ? cy.wait(200) : cy.wait(1000);
        checkTimelineRecursively(attempts - 1, false);
        return;
      }

      const feedText = $feed.text();
      const normalisedFeedText = feedText.replace(/\s+/g, ' ').trim();
      const hasTimelinePosts = $feed.find('[data-cy="timeline-posts"]').length > 0;
      const hasEmptyState = normalisedFeedText.includes('No posts found');
      const isLoadingPosts = normalisedFeedText.includes('Loading posts...');
      const isLoadingHeader = normalisedFeedText.includes('Loading header...');
      const isLoadingContent = normalisedFeedText.includes('Loading content...');

      cy.log('hasTimelinePosts: ', String(hasTimelinePosts));
      cy.log('hasEmptyState: ', String(hasEmptyState));
      cy.log('isLoadingPosts: ', String(isLoadingPosts));
      cy.log('isLoadingHeader: ', String(isLoadingHeader));
      cy.log('isLoadingContent: ', String(isLoadingContent));

      // Feed has loaded if:
      // 1. Not loading anymore AND
      // 2. Either timeline-posts exists (has posts) OR empty state is shown (no posts)
      if (!isLoadingPosts && !isLoadingHeader && !isLoadingContent && (hasTimelinePosts || hasEmptyState)) {
        // Feed has loaded successfully
        return;
      }

      // Still waiting for feed to load
      firstCheck ? cy.wait(200) : cy.wait(1000);
      checkTimelineRecursively(attempts - 1, false);
    });
  };

  checkTimelineRecursively(10);
};

// wait for bookmarks to not show "Save posts for later" or "Loading"
export const waitForBookmarksToLoad = (seconds: number = 6) => {
  const checkBookmarksRecursively = (attempts: number, firstCheck: boolean = true) => {
    if (attempts <= 0) assert(false, "Bookmarks still show 'Save posts for later' or 'Loading' after 5 seconds");

    cy.get('#bookmarked-posts')
      .invoke('text')
      .then((text) => {
        if (text.includes('Save posts for later') || text.includes('Loading')) {
          firstCheck ? cy.wait(200) : cy.wait(1000);
          checkBookmarksRecursively(attempts - 1, false);
        }
      });
  };
  checkBookmarksRecursively(seconds);
};

// todo: consider using PostType enum
const findAndCountPostsInFeed = (filterText: string, expectedCount: number) => {
  cy.get('body').then(($body) => {
    // If timeline-posts doesn't exist (empty feed state), assert expectedCount is 0
    if ($body.find('[data-cy="timeline-posts"]').length === 0) {
      expect(expectedCount, `Expected ${expectedCount} posts with "${filterText}" but timeline is empty`).to.eq(0);
      return;
    }

    cy.get('[data-cy="timeline-posts"]')
      .find('[data-cy="post-card"]')
      .then(($posts) => {
        // Filter posts by text
        const matchingPosts = $posts.filter((_idx, element) => element.innerText.includes(filterText));

        // Assert that the correct number of posts are found with the provided text
        expect(matchingPosts).to.have.length(expectedCount);
      });
  });
};

export const cannotFindPostInFeed = (filterText: string) => {
  findAndCountPostsInFeed(filterText, 0);
};

export const countPostsInFeed = (filterText: string, expectedCount: number) => {
  findAndCountPostsInFeed(filterText, expectedCount);
};

// can be used in post or article creation
export const addImage = (fileName = 'mustache-you.png') => {
  const imagePath = Cypress.config('fixturesFolder') + `/${fileName}`;
  cy.get('input[type="file"]').selectFile(
    imagePath,
    { force: true }, // force to bypass visibility check of hidden input field
  );
};

// The app never retries a write the homeserver rejected as unauthenticated; the SDK may refresh its
// bearer and replay the request once before the error reaches the app, so allow at most two attempts.
export const expectSessionExpiredWithoutRetryLoop = (writeAlias: string) => {
  cy.get('[data-cy="toast"]').filter(':visible').should('contain.text', 'Session expired. Please sign in.');
  cy.get(`${writeAlias}.all`).should('have.length.within', 1, 2);
  cy.location('pathname').should('eq', '/home');
};

// Only restoreStatus marks the session as needing sign-in, and it is not persisted: a reload hydrates the
// saved session reference and boot restores it, which is how a user recovers from the session-expired prompt.
export const restoreSessionByReload = () => {
  cy.visit('/home');
  waitForFeedToLoad();
  cy.get(isMobile() ? '[data-cy="footer-nav-profile-btn"]' : '[data-cy="header-nav-profile-btn"]')
    .filter(':visible')
    .should('have.length', 1);
  cy.get('[data-cy="home-post-input"]').find('[data-cy="post-input-textarea"]').should('not.have.attr', 'readonly');
};

const newPostDialog = () => cy.get('[data-cy="new-post-input"]').closest('[data-cy="dialog-content"]');

export const draftsDialog = () =>
  cy.contains('[data-testid="dialog-title"]', /^Drafts$/).closest('[data-cy="dialog-content"]');

export const openDraftsMenuFromComposer = (composerSelector: string) => {
  cy.get(composerSelector).should('be.visible').find(DRAFTS_MENU_BUTTON).should('be.visible').click();
  draftsDialog().should('be.visible');
};

export const closeDraftsMenu = () => {
  draftsDialog().children('[data-testid="dialog-close"]').click();
  cy.contains('[data-testid="dialog-title"]', /^Drafts$/).should('not.exist');
};

const assertArticleCoverLoaded = () => {
  // Remove image is centred on the preview, so assert the cover frame is visible and the image decoded.
  cy.get('[data-testid="article-cover"]')
    .should('be.visible')
    .find('img[alt="Image preview"]')
    .should('exist')
    .and(($img) => {
      const image = $img[0] as HTMLImageElement;
      expect(image.complete, 'article cover loaded').to.eq(true);
      expect(image.naturalWidth, 'article cover decoded width').to.be.greaterThan(0);
    });
};

export const assertArticleDraftInComposer = ({
  title,
  body,
  withCover = false,
}: {
  title: string;
  body: string;
  withCover?: boolean;
}) => {
  cy.get(ARTICLE_CONTENT_TAB).should('be.visible').click();
  showArticleTitle();
  cy.get(ARTICLE_TITLE_INPUT).should('have.value', title);
  showArticleContent();
  cy.get('.mdxeditor-root-contenteditable').should('be.visible').and('contain.text', body);
  if (withCover) {
    showArticleHeader();
    assertArticleCoverLoaded();
  }
};

// Adds the cover image and body before the title so the first autosave labelled with `title`
// is guaranteed to contain all three fields in IndexedDB.
export const fillArticleDraftForAutosave = ({
  title,
  body,
  withCover = true,
}: {
  title: string;
  body: string;
  withCover?: boolean;
}) => {
  if (withCover) {
    showArticleHeader();
    addArticleCover();
    assertArticleCoverLoaded();
  }

  cy.get(ARTICLE_CONTENT_TAB).should('be.visible').click();
  setArticleBody(body);
  // Wait for usePostInput's 500ms body debounce before typing the title
  cy.wait(ARTICLE_FIELD_DEBOUNCE_MS);

  showArticleTitle();
  cy.get(ARTICLE_TITLE_INPUT).clear().type(title, { delay: 0 }).should('have.value', title);
};

export const clearArticleComposer = () => {
  showArticleHeader();
  cy.get('[data-cy="post-input-attachment-remove"]').should('be.visible').click();
  cy.get('img[alt="Image preview"]').should('not.exist');
  cy.get(ARTICLE_CONTENT_TAB).should('be.visible').click();
  showArticleTitle();
  cy.get(ARTICLE_TITLE_INPUT).clear().should('have.value', '');
  showArticleContent();
  cy.get(ARTICLE_MARKDOWN_MODE_BUTTON).scrollIntoView().click();
  cy.get(ARTICLE_MARKDOWN_TEXTAREA).filter(':visible').should('be.visible').clear().should('have.value', '');
};

export const savePostDraftFromDialog = (postContent: string): Cypress.Chainable<{ postPath: string }> => {
  const saveAlias = Cypress._.uniqueId('savePostDraft');
  const publicAlias = Cypress._.uniqueId('publicDraftPostWrite');

  cy.get('[data-cy="new-post-btn"]').click();
  newPostDialog().should('be.visible');

  cy.get('[data-cy="new-post-input"]').within(() => {
    cy.get('[data-cy="post-input-textarea"]').should('have.value', '').type(postContent);
  });

  cy.intercept('PUT', '**/priv/social/v1/posts/*/*').as(saveAlias);
  cy.intercept('PUT', '**/pub/social/v1/posts/**').as(publicAlias);

  newPostDialog().children('[data-testid="dialog-close"]').click();
  cy.get(DIALOG_SAVE_DRAFT_SAVE).should('be.visible').click();

  cy.contains('[data-cy="toast"]', 'Draft saved').should('be.visible');
  cy.get('[data-cy="dialog-content"]').should('not.exist');

  return cy.wait(`@${saveAlias}`).then((interception) => {
    expect(interception.response?.statusCode, 'private post draft status').to.eq(201);
    const postPath = new URL(interception.request.url).pathname;
    expect(postPath, 'private post draft path').to.match(/^\/priv\/social\/v1\/posts\/[^/]+\/[^/]+\.json$/);
    return cy
      .get(`@${publicAlias}.all`)
      .should('have.length', 0)
      .then(() => ({ postPath }));
  });
};

export const saveArticleDraftFromDialog = ({
  title,
  body,
  withCover = true,
}: {
  title: string;
  body: string;
  withCover?: boolean;
}): Cypress.Chainable<{ postPath: string; coverPath?: string }> => {
  const postAlias = Cypress._.uniqueId('saveArticleDraft');
  const coverAlias = Cypress._.uniqueId('saveArticleDraftCover');
  const publicAlias = Cypress._.uniqueId('publicDraftWrite');

  cy.get('[data-cy="new-post-btn"]').click();
  newPostDialog().should('be.visible');

  cy.get('[data-cy="new-post-input"]').within(() => {
    switchToArticleMode();
    fillArticleFields({ title, body, imageAction: withCover ? { action: 'add' } : undefined });
  });

  if (withCover) {
    cy.intercept('PUT', '**/priv/social/v1/files/*').as(coverAlias);
  }
  cy.intercept('PUT', '**/priv/social/v1/posts/*/*').as(postAlias);
  cy.intercept('PUT', '**/pub/social/v1/**').as(publicAlias);

  newPostDialog().children('[data-testid="dialog-close"]').click();
  cy.get(DIALOG_SAVE_DRAFT_SAVE).should('be.visible').click();

  cy.contains('[data-cy="toast"]', 'Draft saved').should('be.visible');
  cy.get('[data-cy="dialog-content"]').should('not.exist');

  if (withCover) {
    return cy.wait(`@${coverAlias}`).then((coverInterception) => {
      expect(coverInterception.response?.statusCode, 'private draft cover status').to.eq(201);
      const coverPath = new URL(coverInterception.request.url).pathname;
      expect(coverPath, 'private draft cover path').to.match(/^\/priv\/social\/v1\/files\/[^/]+$/);

      return cy.wait(`@${postAlias}`).then((postInterception) => {
        expect(postInterception.response?.statusCode, 'private article draft status').to.eq(201);
        const postPath = new URL(postInterception.request.url).pathname;
        expect(postPath, 'private article draft path').to.match(/^\/priv\/social\/v1\/posts\/[^/]+\/[^/]+\.json$/);
        return cy
          .get(`@${publicAlias}.all`)
          .should('have.length', 0)
          .then((): { postPath: string; coverPath?: string } => ({ postPath, coverPath }));
      });
    });
  }

  return cy.wait(`@${postAlias}`).then((postInterception) => {
    expect(postInterception.response?.statusCode, 'private article draft status').to.eq(201);
    const postPath = new URL(postInterception.request.url).pathname;
    expect(postPath, 'private article draft path').to.match(/^\/priv\/social\/v1\/posts\/[^/]+\/[^/]+\.json$/);
    return cy
      .get(`@${publicAlias}.all`)
      .should('have.length', 0)
      .then((): { postPath: string; coverPath?: string } => ({ postPath }));
  });
};

export const reopenDraftInNewPostDialog = (label: string, assertComposer: () => void) => {
  cy.get('[data-cy="new-post-btn"]').click();
  newPostDialog().should('be.visible');

  openDraftsMenuFromComposer('[data-cy="new-post-input"]');
  draftsDialog().contains('li button', label).should('be.visible').click();
  cy.contains('[data-testid="dialog-title"]', /^Drafts$/).should('not.exist');

  cy.get('[data-cy="new-post-input"]').within(assertComposer);

  newPostDialog().children('[data-testid="dialog-close"]').click();
  cy.get(DIALOG_SAVE_DRAFT_DISCARD).should('be.visible').click();
  cy.get('[data-cy="dialog-content"]').should('not.exist');
};

export const deleteDraftFromNewPostMenu = (label: string, expectedPostPath: string, expectedMediaPath?: string) => {
  const deletePostAlias = Cypress._.uniqueId('deleteDraftPost');
  const deleteMediaAlias = Cypress._.uniqueId('deleteDraftMedia');

  cy.get('[data-cy="new-post-btn"]').click();
  newPostDialog().should('be.visible');
  openDraftsMenuFromComposer('[data-cy="new-post-input"]');

  cy.intercept('DELETE', `**${expectedPostPath}`).as(deletePostAlias);
  if (expectedMediaPath) {
    cy.intercept('DELETE', `**${expectedMediaPath}`).as(deleteMediaAlias);
  }

  draftsDialog().contains('li', label).should('be.visible').find(DRAFTS_DELETE_BUTTON).should('be.visible').click();

  draftsDialog().should('not.contain.text', label);
  cy.wait(`@${deletePostAlias}`).its('response.statusCode').should('eq', 204);
  if (expectedMediaPath) {
    cy.wait(`@${deleteMediaAlias}`).its('response.statusCode').should('eq', 204);
  }

  closeDraftsMenu();
  newPostDialog().children('[data-testid="dialog-close"]').click();
  cy.get('[data-cy="dialog-content"]').should('not.exist');
};

/**
 * Deletes the app's local Dexie database (`franky`) while leaving the SDK's `pubky-auth`
 * session database untouched, so the next reload recreates IndexedDB from network queries.
 */
export const wipeAppIndexedDb = () =>
  cy.window().then(
    (win) =>
      new Cypress.Promise<void>((resolve, reject) => {
        const request = win.indexedDB.deleteDatabase(APP_DB_NAME);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error ?? new Error(`Failed to delete IndexedDB "${APP_DB_NAME}"`));
      }),
  );
