import type { Interception } from 'cypress/types/net-stubbing';
import { applyContentFilter } from '../support/collections';
import { searchForProfileByPubky } from '../support/contacts';
import { goToProfilePageFromHeader } from '../support/header';
import { V1_MEDIA_ROUTE, expectImageServed, imagesFrom } from '../support/media';
import { notificationsIndexed, postIndexed, postTagsIndexed, userSearchIndexed, waitForNexus } from '../support/nexus';
import { createPostViaApi, seedUserViaApi } from '../support/seed';
import { slowCypressDown } from 'cypress-slow-down';
// registers the cy.slowDown and cy.slowDownEnd commands
import 'cypress-slow-down/commands';
import {
  latestPostInFeedContentEq,
  createQuickPost,
  createQuickPostWithMention,
  createPostFromDialog,
  createQuickArticle,
  createArticleFromDialog,
  articleInFeedEq,
  deletePost,
  editPost,
  editArticle,
  fastTagPostInFeed,
  replyToPost,
  repostPost,
  MAX_POST_LENGTH,
  createQuickPostWithImage,
  expectSessionExpiredWithoutRetryLoop,
  fillArticleFields,
  PostOrReply,
  restoreSessionByReload,
  switchToArticleMode,
  waitForFeedToLoad,
  showArticleTitle,
  assertArticleDraftInComposer,
  clearArticleComposer,
  closeDraftsMenu,
  deleteDraftFromNewPostMenu,
  draftsDialog,
  fillArticleDraftForAutosave,
  openDraftsMenuFromComposer,
  reopenDraftInNewPostDialog,
  saveArticleDraftFromDialog,
  savePostDraftFromDialog,
  wipeAppIndexedDb,
} from '../support/posts';
import {
  expectV1PostWrite,
  parseRequestBody,
  postIdFromWriteUrl,
  postVersionFromWriteUrl,
  taggedPostFromInterception,
} from '../support/nexus';
import {
  expectTimelineContains,
  expectTimelineOmits,
  expectVisibleReachSelected,
  expectVisibleSortSelected,
  resetHomeFeedToAllRecent,
  revealPostInTimeline,
} from '../support/feeds';
import { goToCollectionsPage } from '../support/header';
import { itMobile } from '../support/mobile';
import { openProfileTab } from '../support/profile';
import { defaultMs } from '../support/slow-down';
import { CheckForNewPosts, HasBackedUp, PostType, WaitForNewPosts } from '../support/types/enums';

const username = 'Poster';

const imageFixturePath = () => `${Cypress.config('fixturesFolder')}/mustache-you.png`;

// The one image of a post in the feed that is served from a v1 file route (its attachment or article cover)
const postMediaImage = (filterText: string) =>
  cy.findFirstPostInFeedFiltered(filterText).find('img').filter(imagesFrom(V1_MEDIA_ROUTE));

// Checks the bytes of that image; a reload the check needs waits for the feed like every other reload here
const expectPostMediaServed = (filterText: string) =>
  expectImageServed(() => postMediaImage(filterText), V1_MEDIA_ROUTE, { afterReload: waitForFeedToLoad });

const pdfAttachment = {
  contents: Cypress.Buffer.from('e2e file attachment'),
  fileName: 'notes.pdf',
  mimeType: 'application/pdf',
};

const submitHomePost = (postContent: string, files?: Cypress.FileReference | Cypress.FileReference[]) => {
  // One alias per submit. Reusing `postCreated` makes `cy.wait` return an earlier post's
  // 201: Cypress keeps every route with that alias and yields the first response not yet waited for.
  // Not derived from the content: a `.` in it would be read as an alias index.
  const alias = Cypress._.uniqueId('homePostCreated');
  const attachments = files === undefined ? [] : Array.isArray(files) ? files : [files];

  cy.get('[data-cy="home-post-input"]:visible')
    .should('be.visible')
    .within(() => {
      cy.get('[data-cy="post-input-textarea"]:visible').click();
      if (attachments.length > 0) {
        // The file picker is hidden; the composer takes the same files as a drop.
        cy.root().selectFile(attachments, { action: 'drag-drop' });
        cy.get('[data-cy="post-input-attachment-remove"]:visible').should('have.length', attachments.length);
      }
      cy.get('[data-cy="post-input-textarea"]:visible').type(postContent).should('have.value', postContent);
      // A post version is `posts/{id}/{editId}.json`, which media uploads under `/files/` never match.
      cy.intercept('PUT', '**/pub/social/v1/posts/*/*', (req) => {
        if (JSON.stringify(parseRequestBody(req.body)).includes(postContent)) req.alias = alias;
      });
      cy.get('[data-cy="post-input-action-bar-post"]:visible').should('not.be.disabled').click();
      cy.wait(`@${alias}`).then(expectV1PostWrite);
      cy.get('[data-cy="post-input-textarea"]:visible').should('have.value', '');
    });
};

// A post opened from a feed is an overlay: the feed stays mounted under `display: none`
// (`(feeds)/layout.tsx`) and its cards carry the same post text. Thread queries take only what is shown.
const VISIBLE_POST_TEXT = '[data-cy="post-text"]:visible';

const expectPostTextOrder = (ordered: string[]) => {
  cy.get(VISIBLE_POST_TEXT).should(($texts) => {
    const values = $texts.toArray().map((el) => el.textContent ?? '');
    let previous = -1;
    ordered.forEach((snippet) => {
      const index = values.findIndex((value) => value.includes(snippet));
      expect(index, snippet).to.be.greaterThan(previous);
      previous = index;
    });
  });
};

// A thread reply wraps its nested replies, so a control belongs to the reply whose own text
// (the first post text under its nearest `thread-reply`) matches.
const threadReplyControl = (replyText: string, selector: string) =>
  cy
    .get(`[data-cy="thread-reply"] ${selector}`)
    .filter(':visible')
    .filter((_, el) => {
      const reply = el.closest('[data-cy="thread-reply"]');
      return (reply?.querySelector('[data-cy="post-text"]')?.textContent ?? '').includes(replyText);
    })
    .should('have.length', 1);

const replyOnThread = (parentText: string, replyContent: string) => {
  threadReplyControl(parentText, '[data-cy="post-reply-btn"]').click();

  cy.get('[data-cy="reply-post-input"]').should('be.visible');
  cy.get('[data-cy="reply-post-input"]').within(() => {
    cy.get('[data-cy="post-input-textarea"]').should('have.value', '').type(replyContent);
    cy.intercept('PUT', '**/pub/social/v1/posts/**').as('replyCreated');
    cy.get('[data-cy="post-input-action-bar-reply"]').click();
    cy.wait('@replyCreated').its('response.statusCode').should('eq', 201);
  });
  cy.get('[data-cy="reply-post-input"]').should('not.exist');
  cy.contains(VISIBLE_POST_TEXT, replyContent).should('be.visible');
};

// The app memoizes Nexus GETs per URL for this long (`nexusQueryClient` staleTime). A head poll
// whose head has not moved repeats its URL, so only the first poll tick after this window reaches
// the network, and the intercept.
const NEXUS_STALE_TIME_MS = 20_000;

// Time for the next head poll to reach the network: the first poll tick past the stale window, plus
// one more interval of slack for the tick's own async work.
const headPollTimeout = () =>
  cy
    .window()
    .its('__PUBKY_CONFIG__.streamPollIntervalMs')
    .then((intervalMs: number) => (Math.ceil(NEXUS_STALE_TIME_MS / intervalMs) + 1) * intervalMs);

// Waits through head polls until one offers `postId` as newer than the feed head.
const waitForHeadPollOffering = (postId: string, timeout: number, polls = 8) => {
  cy.wait('@streamHeadPoll', { timeout }).then(({ response }) => {
    const keys: string[] = Array.isArray(response?.body?.post_keys) ? response.body.post_keys : [];
    if (keys.some((key) => key.endsWith(`:${postId}`))) return;
    expect(polls, `head polls left before Nexus offers deleted post ${postId}`).to.be.greaterThan(1);
    waitForHeadPollOffering(postId, timeout, polls - 1);
  });
};

describe('posts', () => {
  before(() => {
    slowCypressDown();

    // create profile to post from
    cy.onboardAsNewUser(username, 'Big on posting.');
    waitForFeedToLoad();
  });

  beforeEach(() => {
    // in case it gets changed by a test and not reset
    cy.slowDown(defaultMs);

    // sign in if not already
    cy.location('pathname').then((currentPath) => {
      if (currentPath !== '/home') {
        cy.signInWithPubkyRing(username);
      }
    });
  });

  itMobile('can post from quick post box', () => {
    const postContent = `I can post using the quick post box! ${Date.now()}`;
    createQuickPost(postContent);

    // verify the post is displayed correctly in feed
    latestPostInFeedContentEq(postContent);

    // reload and check post is still displayed correctly
    cy.reload();
    latestPostInFeedContentEq(postContent);
  });

  it('can post from new post', () => {
    const postContent = `I can make a new post! ${Date.now()}`;
    createPostFromDialog(postContent);

    // wait and click 'see new posts' button
    cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.Yes);

    // verify the post is displayed correctly in feed
    latestPostInFeedContentEq(postContent);

    // reload and check post is still displayed correctly
    cy.reload();
    latestPostInFeedContentEq(postContent);
  });

  itMobile('can edit a post', () => {
    const postContent = `I can edit this post! ${Date.now()}`;
    const editedContent = `I have edited this post! ${Date.now()}`;

    cy.intercept('PUT', '**/pub/social/v1/posts/*/*').as('postVersion');
    createQuickPost(postContent);
    latestPostInFeedContentEq(postContent);

    editPost({ newPostContent: editedContent, filterText: postContent });

    latestPostInFeedContentEq(editedContent);

    // A post is a directory of versions: its first is named after it, and an edit adds a later one beside it
    cy.get<Interception[]>('@postVersion.all')
      .should('have.length', 2)
      .then((writes) => {
        const [created, edited] = writes.map(({ request }) => postVersionFromWriteUrl(request.url));
        expect(created?.editId, 'first version').to.eq(created?.postId);
        expect(edited?.postId, 'edited post').to.eq(created?.postId);
        expect(String(edited?.editId) > String(created?.editId), 'edit sorts after the post').to.eq(true);
      });

    // Reload and check post is still displayed with edited content
    cy.reload();
    latestPostInFeedContentEq(editedContent);
  });

  it('can post with maximum character limit (2000)', () => {
    const prefix = `I can make a max length post! ${Date.now()} `;
    const fillerLength = Math.max(0, MAX_POST_LENGTH - prefix.length);
    const postContent = `${prefix}${'o'.repeat(fillerLength)}`;

    createQuickPost(postContent, [], MAX_POST_LENGTH);

    cy.findFirstPostInFeed().within(() => {
      cy.get('[data-cy="post-text"]').should('contain.text', prefix.trim());
      cy.get('button[aria-label="Show full post content"]').should('be.visible').click();
      cy.get('button[aria-label="Show full post content"]').should('not.exist');
      cy.get('[data-cy="post-text"]').should('contain.text', postContent);
    });
    cy.location('pathname').should('eq', '/home');
  });

  it('can post with emojis', () => {
    const postContent = `🥋🗾⛩️ I can post with emojis! ${Date.now()}`;

    createQuickPost(postContent, []);

    latestPostInFeedContentEq(postContent);
  });

  it('can post with image upload', () => {
    const postContent = `I can post with an image! ${Date.now()}`;
    createQuickPostWithImage(postContent);

    cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-text"]').should('contain.text', postContent);
      cy.get('img').should('be.visible');
    });
  });

  it('can edit a post to change and then remove its image', () => {
    const postContent = `I can edit this post's image! ${Date.now()}`;
    createQuickPostWithImage(postContent);

    cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-text"]').should('contain.text', postContent);
      cy.get('img').should('be.visible');
    });

    // Local blob URLs stay cached until reload; the unique static URL is only
    // available after a refresh, so capture that before replacing the image.
    cy.reload();
    waitForFeedToLoad();
    cy.findFirstPostInFeedFiltered(postContent).within(() => {
      cy.get('[data-cy="post-text"]').should('contain.text', postContent);
      cy.get('img')
        .should('be.visible')
        .and(($img) => {
          expect($img.attr('src')).to.not.include('blob:');
        })
        .invoke('attr', 'src')
        .as('originalImageSrc');
    });
    // The upload comes back from Nexus's v1 file route, as bytes the browser decodes
    expectPostMediaServed(postContent);

    editPost({
      filterText: postContent,
      imageAction: { action: 'replace' },
    });

    cy.reload();
    waitForFeedToLoad();
    cy.get('@originalImageSrc').then((originalImageSrc) => {
      cy.findFirstPostInFeedFiltered(postContent).within(() => {
        cy.get('[data-cy="post-text"]').should('contain.text', postContent);
        cy.get('img')
          .should('be.visible')
          .and(($img) => {
            expect($img.attr('src')).to.not.equal(String(originalImageSrc));
          });
      });
    });
    // This checks a second file only because the `src` changed above and the replacement fixture (mustache-edit.png)
    // has other bytes: a fixture with the first one's bytes would hash to the same URL and make this a repeat
    expectPostMediaServed(postContent);

    editPost({ filterText: postContent, imageAction: { action: 'remove' } });

    cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-text"]').should('contain.text', postContent);
      cy.get('img').should('not.exist');
    });

    cy.reload();
    waitForFeedToLoad();
    cy.findFirstPostInFeedFiltered(postContent).within(() => {
      cy.get('[data-cy="post-text"]').should('contain.text', postContent);
      cy.get('img').should('not.exist');
    });
  });

  it('can post with embedded link', () => {
    const link = 'https://www.youtube.com/watch?v=989-7xsRLR4';
    const embedId = '989-7xsRLR4';
    // A raw URL renders as its host alone, so the text used to find the post again
    // must be the part of the content that is shown verbatim.
    const marker = `I can post with an embedded link! ${Date.now()}`;
    const postContent = `${marker} ${link}`;

    cy.get('[data-cy="home-post-input"]').within(() => {
      cy.get('textarea').click().type(postContent);
      cy.get('iframe[data-testid="YouTube video player"]')
        .should('be.visible')
        .should('have.attr', 'src')
        .and('include', `youtube-nocookie.com/embed/${embedId}`);
      cy.get('[data-cy="post-input-action-bar-post"]').click();
    });

    cy.findFirstPostInFeedFiltered(marker, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-text"]').should('contain.text', marker);
      // Compacted to the host, with the full destination kept on the anchor itself.
      cy.get('[data-cy="post-text"] a')
        .should('have.text', 'youtube.com')
        .and('have.attr', 'href', link)
        .and('have.attr', 'aria-label', link);
      cy.get('iframe[data-testid="YouTube video player"]')
        .should('be.visible')
        .should('have.attr', 'src')
        .and('include', `youtube-nocookie.com/embed/${embedId}`);
    });
  });

  it('can post with profile reference', () => {
    const uniquePrefix = Cypress._.uniqueId(Date.now().toString().slice(-2));
    const otherUsername = 'Jeremy The Poser';
    const fullUsername = `${uniquePrefix}-${otherUsername}`;
    const pubkyAlias = 'mention_pubky';

    cy.signOut(HasBackedUp.Yes);
    cy.onboardAsNewUser(fullUsername, 'My account will be referenced in a post.', pubkyAlias);
    cy.signOut(HasBackedUp.Yes);
    cy.signInWithPubkyRing(username);

    cy.get(`@${pubkyAlias}`).then((pubky) => {
      const pubkyText = String(pubky);
      const mention = pubkyText.startsWith('pk:') || pubkyText.startsWith('pubky') ? pubkyText : `pk:${pubkyText}`;
      const postContent = `I can post with a profile reference! ${Date.now()}`;

      createQuickPost(`${postContent} ${mention}`);

      cy.findFirstPostInFeed().within(() => {
        cy.get('[data-cy="post-text"]').should('contain.text', postContent);
        cy.get('[data-cy="post-text"]').find('a[href^="/profile/"]').should('contain.text', '@');
        cy.get('[data-cy="post-text"]').should('contain.text', otherUsername);
      });
    });
  });

  it('can mention a profile picked from the @ autocomplete', () => {
    // A name with a space covers multi-word mention lookup (https://github.com/pubky/pubky-app/issues/1638)
    seedUserViaApi(`Mention Me ${String(Date.now()).slice(-6)}`).then((mentioned) => {
      waitForNexus(userSearchIndexed(mentioned));

      createQuickPostWithMention(mentioned.name);

      // The autocomplete inserted a real mention, which links to the profile, not just the name
      cy.findFirstPostInFeed().within(() => {
        cy.get(`[data-cy="post-text"] a[href="/profile/${mentioned.id}"]`).should('contain.text', `@${mentioned.name}`);
      });
    });
  });

  it('can delete a post', () => {
    const postContent = `I can delete this post! ${Date.now()}`;
    createQuickPost(postContent);

    latestPostInFeedContentEq(postContent);

    deletePost({ type: PostOrReply.Post });

    cy.get('[data-cy="timeline-posts"]').should('not.contain.text', postContent);

    // Reload and check post is still deleted
    cy.reload();
    cy.get('[data-cy="timeline-posts"]').should('not.contain.text', postContent);
  });

  itMobile('can edit and delete a post from the profile posts tab', () => {
    const postContent = `I can edit this post from my profile! ${Date.now()}`;
    const editedContent = `I have edited this post from my profile! ${Date.now()}`;
    createQuickPost(postContent);

    goToProfilePageFromHeader();
    openProfileTab('posts');
    expectTimelineContains(postContent);

    editPost({ newPostContent: editedContent, filterText: postContent });
    cy.findFirstPostInFeedFiltered(editedContent).should('be.visible');

    cy.intercept('DELETE', '**/pub/social/v1/posts/*/*').as('versionDeleted');
    deletePost({ filterText: editedContent });
    cy.get('[data-cy="timeline-posts"]').should('not.contain.text', editedContent);
    // The post and its edit are one version each
    cy.get('@versionDeleted.all').should('have.length', 2);

    // Reload and check post is still deleted
    cy.reload();
    cy.get('[data-cy="timeline-posts"]').should('not.contain.text', editedContent);
  });

  it("cannot delete other profile's post", () => {
    cy.signOut(HasBackedUp.Yes);
    cy.onboardAsNewUser('Del Boy', 'Try delete my post.');

    const postContent = `No one else can delete this post! ${Date.now()}`;
    createQuickPost(postContent);

    cy.signOut(HasBackedUp.Yes);
    cy.signInWithPubkyRing(username);

    cy.findPostInFeed(0, postContent, CheckForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-more-btn"]').click();
    });
    cy.get('[data-cy="post-menu-action-copy-pubky"]').should('be.visible');
    cy.get('[data-cy="post-menu-action-delete"]').should('not.exist');
  });

  it('can report a post', () => {
    const canReportPostContent = `This post will be reported! ${Date.now()}`;
    const cannotReportPostContent = `This post will not be reported! ${Date.now()}`;
    const reportReason = 'E2e test report reason.';

    createQuickPost(canReportPostContent);
    cy.signOut(HasBackedUp.Yes);
    cy.onboardAsNewUser('Reporter', 'I can report a post.');

    createQuickPost(cannotReportPostContent);

    cy.findFirstPostInFeedFiltered(cannotReportPostContent, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-more-btn"]').click();
    });
    cy.get('[data-cy="post-menu-action-report"]').should('not.exist');
    // click copy link option to dismiss post menu
    cy.get('[data-cy="post-menu-action-copy-link"]').click();

    cy.findFirstPostInFeedFiltered(canReportPostContent, CheckForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-more-btn"]').click();
    });
    cy.get('[data-cy="post-menu-action-report"]').click();

    cy.get('[data-cy="dialog-content"]').should('be.visible');
    cy.get('[data-cy="report-issue-harassment"]').click();
    cy.get('[data-cy="report-issue-step-next"]').click();

    cy.get('[data-cy="report-reason-input"]').type(reportReason);
    cy.intercept('POST', '/api/report', { statusCode: 200 }).as('reportPost');
    cy.get('[data-cy="report-reason-step-submit"]').click();

    cy.wait('@reportPost').its('response.statusCode').should('eq', 200);

    cy.get('[data-cy="dialog-content"]')
      .should('be.visible')
      .within(() => {
        cy.contains('Report Sent').should('be.visible');
        cy.contains('Your report will be reviewed soon. Thank you.').should('be.visible');
      });

    cy.get('[data-cy="report-success-close"]').click();
    cy.get('[data-cy="dialog-content"]').should('not.exist');
  });

  it('can tag whilst creating post', () => {
    const postContent = `I can post with tags! ${Date.now()}`;
    const tags = ['alpacas', 'llamas', 'vicuñas'];

    cy.get('[data-cy="home-post-input"]').within(() => {
      cy.get('textarea').click().type(postContent);
      cy.get('[data-cy="post-tag-add-button"]').click();
      tags.forEach((tag) => {
        cy.get('[data-cy="add-tag-input"]').type(`${tag}{enter}`);
        cy.contains(tag).should('be.visible');
      });
      cy.get('[data-cy="post-input-action-bar-post"]').click();
    });

    cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-text"]').should('contain.text', postContent);
      tags.forEach((tag) => {
        cy.contains('button', tag).should('be.visible').find('[data-cy="post-tag-count"]').should('have.text', '1');
      });
    });
  });

  itMobile('can tag and remove tags from existing post on feed page', () => {
    const postContent = `I can add and remove tags from my existing post on the feed page! ${Date.now()}`;
    const tag1 = 'bananas';
    const tag2 = 'pyjamas';
    const tag3 = 'rastas';

    createQuickPost(postContent);

    fastTagPostInFeed([tag1, tag2, tag3], postContent);

    cy.get<Interception>('@putTag').then((interception) => {
      const { authorId, postId } = taggedPostFromInterception(interception);
      waitForNexus(postTagsIndexed({ authorId, id: postId }, [tag1, tag2, tag3]));
    });

    cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      [tag1, tag2, tag3].forEach((tag) => {
        cy.contains('button', tag).should('be.visible').find('[data-cy="post-tag-count"]').should('have.text', '1');
      });
      cy.intercept('DELETE', '**/pub/social/v1/tags/**').as('deleteTag');
      cy.contains('button', tag2).click();
      cy.wait('@deleteTag').its('response.statusCode').should('eq', 204);
      cy.contains('button', tag2).should('be.visible').find('[data-cy="post-tag-count"]').should('have.text', '0');
      cy.intercept('PUT', '**/pub/social/v1/tags/**').as('putTag');
      cy.contains('button', tag2).click();
      cy.wait('@putTag').its('response.statusCode').should('eq', 201);
      cy.contains('button', tag2).should('be.visible').find('[data-cy="post-tag-count"]').should('have.text', '1');
    });

    cy.reload();

    cy.findFirstPostInFeed().within(() => {
      [tag1, tag2, tag3].forEach((tag) => {
        cy.contains('button', tag).should('be.visible').find('[data-cy="post-tag-count"]').should('have.text', '1');
      });
    });
  });

  itMobile("can tag another profile's post from the feed and from their profile", () => {
    const stamp = Date.now();
    const postContent = `Tag my post from anywhere! ${stamp}`;
    const feedTag = `feed${String(stamp).slice(-6)}`;
    const profileTag = `prof${String(stamp).slice(-6)}`;
    const expectTagsOnPost = (tags: string[]) => {
      expectTimelineContains(postContent);
      cy.findFirstPostInFeedFiltered(postContent).within(() => {
        tags.forEach((tag) => {
          cy.get(`[data-cy="post-tag"][data-tag-label="${tag}"]`).filter(':visible').should('have.length.at.least', 1);
        });
      });
    };

    seedUserViaApi(`Tag Target ${String(stamp).slice(-6)}`).then((author) => {
      createPostViaApi(author, postContent).then((post) => {
        waitForNexus(postIndexed(post));

        // * tag the post from the home feed. Reach All lists authors the viewer does not follow. The
        // feed loaded before the post existed, so it arrives through 'See new posts' unless the
        // reach change already refetched it.
        resetHomeFeedToAllRecent();
        expectVisibleReachSelected('all-reach-toggle');
        expectVisibleSortSelected('recent-sort-toggle');
        revealPostInTimeline(postContent);
        fastTagPostInFeed([feedTag], postContent);
        expectTagsOnPost([feedTag]);

        // * tag the same post from the Posts tab of the author's profile
        searchForProfileByPubky(author.pubky, author.name);
        openProfileTab('posts');
        expectTimelineContains(postContent);
        fastTagPostInFeed([profileTag], postContent);
        expectTagsOnPost([feedTag, profileTag]);

        waitForNexus(postTagsIndexed(post, [feedTag, profileTag]));
        cy.reload();
        expectTagsOnPost([feedTag, profileTag]);
      });
    });
  });

  it("can reply to and repost another profile's post", () => {
    const stamp = Date.now();
    const postToReplyTo = `Reply to my post! ${stamp}`;
    const postToRepost = `Repost my post! ${stamp}`;
    const replyContent = `Replying to another profile's post! ${stamp}`;
    const repostContent = `Reposting another profile's post! ${stamp}`;

    // * another profile publishes two posts the viewer has never loaded, so neither is in the
    // viewer's local database until the feed brings it in
    seedUserViaApi(`Reply Target ${String(stamp).slice(-6)}`).then((author) => {
      createPostViaApi(author, postToReplyTo).then((replyTarget) => {
        createPostViaApi(author, postToRepost).then((repostTarget) =>
          waitForNexus(postIndexed(replyTarget), postIndexed(repostTarget)),
        );
      });

      resetHomeFeedToAllRecent();
      revealPostInTimeline(postToRepost);
      expectTimelineContains(postToReplyTo);

      // * reply to the first post from the home feed
      replyToPost({ replyContent, filterText: postToReplyTo });
      cy.findFirstPostInFeedFiltered(replyContent, CheckForNewPosts.No, WaitForNewPosts.Yes).should('be.visible');

      // * repost the second with content: the repost embeds the other profile's post
      repostPost({ repostContent, filterText: postToRepost });
      cy.findFirstPostInFeedFilteredByType(repostContent, PostType.Repost, CheckForNewPosts.No, WaitForNewPosts.Yes)
        .find('[data-cy="post-preview-card"]')
        .should('contain.text', postToRepost);

      // * Nexus indexed both as a reply to and a repost of the author's posts
      waitForNexus(notificationsIndexed(author, 'reply'), notificationsIndexed(author, 'repost'));
    });
  });

  it('can tag and remove tags from existing post on post page (columns layout)', () => {
    const postContent = `I can add and remove tags from my existing post on the post page! ${Date.now()}`;
    const tag1 = 'açorda';
    const tag2 = 'cassava';
    const tag3 = 'feijoada';

    createQuickPost(postContent);

    cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-text"]').click();
    });

    cy.location('pathname').should('contain', '/post/');

    // add three tags to post
    cy.intercept('PUT', '**/pub/social/v1/tags/**').as('putTag');
    cy.get('[data-cy="single-post-card"]').within(() => {
      cy.get('[data-cy="post-tag-add-button"]').click();
      [tag1, tag2, tag3].forEach((tag) => {
        cy.get('[data-cy="add-tag-input"]').filter(':visible').type(`${tag}{enter}`);
        cy.wait('@putTag').its('response.statusCode').should('eq', 201);
      });
    });

    // newly typed tags appear most-recent-first (no success toast)
    cy.get('[data-cy="single-post-card"]').within(() => {
      cy.get('[data-cy="clickable-tags-list"]')
        .filter(':visible')
        .within(() => {
          [tag3, tag2, tag1].forEach((tag, index) => {
            cy.get('[data-cy="post-tag"]').eq(index).should('contain', tag);
          });
        });
    });

    // check tags are added to post with count of 1
    cy.intercept('DELETE', '**/pub/social/v1/tags/**').as('deleteTag');
    cy.get('[data-cy="single-post-card"]').within(() => {
      cy.get('[data-cy="clickable-tags-list"]')
        .filter(':visible')
        .within(() => {
          [tag1, tag2, tag3].forEach((tag) => {
            cy.contains('button', tag).should('be.visible').find('[data-cy="post-tag-count"]').should('have.text', '1');
          });

          // click tag 2 to remove it
          cy.contains('button', tag2).click();
          cy.wait('@deleteTag').its('response.statusCode').should('eq', 204);
          cy.contains('button', tag2).should('be.visible').find('[data-cy="post-tag-count"]').should('have.text', '0');
        });
    });

    cy.reload();

    // check tag 2 is removed from post after page reload
    cy.get('[data-cy="single-post-card"]').within(() => {
      cy.get('[data-cy="clickable-tags-list"]')
        .filter(':visible')
        .within(() => {
          cy.contains('button', tag2).should('not.exist');
        });
    });

    // untag tag 1 after page reload to cover bug https://github.com/pubky/pubky-app/issues/1721
    cy.intercept('DELETE', '**/pub/social/v1/tags/**').as('deleteTag1');
    cy.get('[data-cy="clickable-tags-list"]').within(() => {
      cy.contains('button', tag1).click();
      cy.wait('@deleteTag1').its('response.statusCode').should('eq', 204);
    });
  });

  // Switches layout through the post page's layout filter, which phones do not offer.
  it('can tag and remove tags from existing post on post page (wide layout)', () => {
    const postContent = `I can add and remove tags from my existing post on the post page! ${Date.now()}`;
    const tag1 = 'açorda';
    const tag2 = 'cassava';
    const tag3 = 'feijoada';

    createQuickPost(postContent);

    cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-text"]').click();
    });

    cy.location('pathname').should('contain', '/post/');

    // switch to wide layout
    cy.get('[data-cy="wide-layout-toggle"]').filter(':visible').click();

    // add three tags to post
    cy.intercept('PUT', '**/pub/social/v1/tags/**').as('putTag');
    cy.get('[data-cy="single-post-card"]').within(() => {
      [tag1, tag2, tag3].forEach((tag) => {
        cy.get('[data-cy="add-tag-input"]').filter(':visible').type(`${tag}{enter}`);
        cy.wait('@putTag').its('response.statusCode').should('eq', 201);
      });
    });

    // newly typed tags appear most-recent-first (no success toast)
    cy.get('[data-cy="single-post-card"]').within(() => {
      cy.get('[data-cy="post-tags-panel"]')
        .filter(':visible')
        .find('[data-cy="tag-name"]')
        .should(($names) => {
          const labels = $names.map((_, el) => el.textContent?.trim()).get();
          expect(labels.slice(0, 3)).to.deep.equal([tag3, tag2, tag1]);
        });
    });

    // check tags are added to post with count of 1
    cy.intercept('DELETE', '**/pub/social/v1/tags/**').as('deleteTag');
    cy.get('[data-cy="single-post-card"]').within(() => {
      cy.get('[data-cy="post-tags-panel"]')
        .filter(':visible')
        .within(() => {
          [tag1, tag2, tag3].forEach((tag) => {
            cy.contains('p', tag).should('be.visible').parent().find('[data-cy="tag-count"]').should('have.text', '1');
          });

          // click tag 2 to remove it
          cy.contains('p', tag2).parent().click();
          cy.wait('@deleteTag').its('response.statusCode').should('eq', 204);
          cy.contains('p', tag2).should('be.visible').parent().find('[data-cy="tag-count"]').should('have.text', '0');
        });
    });

    cy.reload();

    // check tag 2 is removed from post after page reload
    cy.get('[data-cy="single-post-card"]').within(() => {
      cy.get('[data-cy="post-tags-panel"]')
        .filter(':visible')
        .within(() => {
          cy.contains('p', tag2).should('not.exist');
        });
    });

    // untag tag 1 after page reload to cover bug https://github.com/pubky/pubky-app/issues/1721
    cy.intercept('DELETE', '**/pub/social/v1/tags/**').as('deleteTag1');
    cy.get('[data-cy="single-post-card"]').within(() => {
      cy.get('[data-cy="post-tags-panel"]')
        .filter(':visible')
        .within(() => {
          cy.contains('p', tag1).parent().click();
          cy.wait('@deleteTag1').its('response.statusCode').should('eq', 204);
        });
    });
  });

  itMobile('can bookmark multiple posts then remove bookmarks', () => {
    const postContent1 = `This post will be bookmarked! ${Date.now()}`;
    const postContent2 = `This post will also be bookmarked! ${Date.now()}`;

    const bookmarkPost = (postContent: string) => {
      cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
        cy.get('[data-cy="post-bookmark-btn"]').click();
      });
      cy.get('[data-cy="post-save-bookmarks-option"]').should('be.visible');
      cy.intercept('PUT', '**/priv/social/v1/bookmarks/**').as('createBookmark');
      cy.intercept('PUT', '**/pub/**/bookmarks/**').as('publicBookmark');
      cy.get('[data-cy="post-save-bookmarks-option"]').click();
      cy.wait('@createBookmark').its('response.statusCode').should('eq', 201);
      // A bookmark is private, in no public layout beside the private one
      cy.get('@publicBookmark.all').should('have.length', 0);
      // click away to dismiss collections popover list
      cy.get('body').click({ force: true });
      cy.get('[data-cy="post-save-bookmarks-option"]').should('not.exist');
    };

    createQuickPost(postContent1);
    bookmarkPost(postContent1);

    createQuickPost(postContent2);
    bookmarkPost(postContent2);

    goToCollectionsPage();
    cy.get('[data-cy="collection-bookmark-card"]').click();
    cy.location('pathname').should('eq', '/collections/bookmarks');

    cy.get('[data-cy="timeline-posts-cards"]').should('contain.text', postContent1);
    cy.get('[data-cy="timeline-posts-cards"]').should('contain.text', postContent2);

    // unbookmark both posts
    cy.get('[data-cy="timeline-posts-cards"]')
      .find('[data-cy="post-card"]')
      .should('have.length', 2)
      .then(($posts) => {
        $posts.each((_idx, element) => {
          cy.wrap(element).find('[data-cy="post-bookmark-btn"]').click();
          cy.intercept('DELETE', '**/priv/social/v1/bookmarks/**').as('deleteBookmark');
          cy.get('[data-cy="post-save-bookmarks-option"]').click();
          cy.wait('@deleteBookmark').its('response.statusCode').should('eq', 204);
          // click away to dismiss collections popover list
          cy.get('body').click({ force: true });
        });
      });

    cy.reload();
    cy.contains('This collection is empty').should('be.visible');
  });

  it('can repost with content then delete the repost', () => {
    const postContent = `This post will be reposted with content! ${Date.now()}`;
    const repostContent = `Reposted with content! ${Date.now()}`;

    createQuickPost(postContent);

    repostPost({ repostContent, filterText: postContent });

    cy.findFirstPostInFeed(CheckForNewPosts.Yes).within(() => {
      cy.contains('[data-cy="post-text"]', repostContent).should('be.visible');
      cy.contains('[data-cy="post-text"]', postContent).should('be.visible');
    });

    deletePost({ type: PostOrReply.Post });

    cy.findFirstPostInFeed().within(() => {
      cy.contains('[data-cy="post-text"]', postContent).should('be.visible');
      cy.contains('Undo repost').should('not.exist');
    });
  });

  it('can repost without content then undo via toast', () => {
    const postContent = `This post will be reposted without content! ${Date.now()}`;
    createQuickPost(postContent);

    // Wait for the new post toast to dismiss before reposting
    cy.contains('[data-cy="toast"]', 'Post published').should('not.exist');

    repostPost({ filterText: postContent });

    cy.intercept('DELETE', '**/pub/social/v1/posts/**').as('postDeleted');

    // After repost, success toast has clickable Undo button
    cy.get('[data-cy="toast"]')
      .should('be.visible')
      .should('contain', 'Reposted')
      .and('contain', 'Undo')
      .within(() => {
        cy.contains('button', 'Undo').click();
      });

    cy.wait('@postDeleted').its('response.statusCode').should('eq', 204);

    // After clicking Undo, the repost should be removed from the feed
    cy.findFirstPostInFeed().within(() => {
      cy.contains('You reposted').should('not.exist');
      cy.contains('[data-cy="post-text"]', postContent).should('be.visible');
    });
  });

  it('can see repost of a deleted post', () => {
    const postContent = `This post will be reposted and deleted! ${Date.now()}`;
    const repostContent = `Reposted with this content! ${Date.now()}`;

    createQuickPost(postContent);
    repostPost({ repostContent, filterText: postContent });

    deletePost({ postIdx: 1, type: PostOrReply.Post });

    cy.findFirstPostInFeed(CheckForNewPosts.Yes).within(() => {
      cy.contains('[data-cy="post-text"]', repostContent).should('be.visible');
    });

    cy.findFirstPostInFeed().within(() => {
      cy.contains('This post has been deleted by its author.').should('be.visible');
      cy.contains('[data-cy="post-text"]', repostContent).should('be.visible');
    });
  });

  it('cannot see reply of a deleted post in feed', () => {
    const postContent = `This post will be replied to! ${Date.now()}`;
    const replyContent = `This is my reply! ${Date.now()}`;

    createQuickPost(postContent);
    replyToPost({ replyContent, filterText: postContent });

    cy.findFirstPostInFeed(CheckForNewPosts.Yes).within(() => {
      cy.contains(replyContent).should('be.visible');
    });

    deletePost({ type: PostOrReply.Post });

    cy.get('[data-cy="timeline-posts"]').should('not.contain.text', replyContent);
    cy.get('[data-cy="timeline-posts"]').should('not.contain.text', postContent);
  });

  it('can edit a reply', () => {
    const postContent = `This post will receive a reply! ${Date.now()}`;
    const replyContent = `This reply will be edited! ${Date.now()}`;
    const editedReplyContent = `This reply has been edited! ${Date.now()}`;

    createQuickPost(postContent);
    replyToPost({ replyContent, filterText: postContent });

    cy.findFirstPostInFeedFiltered(replyContent, CheckForNewPosts.No, WaitForNewPosts.Yes).should('be.visible');
    editPost({ newPostContent: editedReplyContent, filterText: replyContent, type: PostOrReply.Reply });

    cy.findFirstPostInFeedFiltered(editedReplyContent).should('be.visible');
    cy.reload();
    waitForFeedToLoad();
    // After a reload the reply renders a beat after its parent (reply stream, then reply details),
    // and waitForFeedToLoad can return in between; findPostInFeed filters by text only once.
    cy.get('[data-cy="timeline-posts"]').should('contain.text', editedReplyContent);
    cy.findFirstPostInFeedFiltered(editedReplyContent).should('be.visible');
  });

  it('can edit a repost', () => {
    const postContent = `This post will be reposted! ${Date.now()}`;
    const repostContent = `This repost will be edited! ${Date.now()}`;
    const editedRepostContent = `This repost has been edited! ${Date.now()}`;

    createQuickPost(postContent);
    repostPost({ repostContent, filterText: postContent });

    cy.findFirstPostInFeedFiltered(repostContent, CheckForNewPosts.No, WaitForNewPosts.Yes).should('be.visible');
    editPost({ newPostContent: editedRepostContent, filterText: repostContent, type: PostOrReply.Post });

    cy.findFirstPostInFeedFiltered(editedRepostContent).should('be.visible');
    cy.reload();
    waitForFeedToLoad();
    cy.findFirstPostInFeedFiltered(editedRepostContent).should('be.visible');
  });

  itMobile('can create an article from quick post box', () => {
    const title = `Quick article ${Date.now()}`;
    const body = `I can create an article from the quick post box! ${Date.now()}`;

    createQuickArticle(title, body);

    articleInFeedEq(title, body, CheckForNewPosts.No, WaitForNewPosts.Yes);

    cy.reload();
    waitForFeedToLoad();
    articleInFeedEq(title, body);
  });

  itMobile('can create an article from new post', () => {
    const title = `Dialog article ${Date.now()}`;
    const body = `I can create an article from new post! ${Date.now()}`;

    createArticleFromDialog(title, body);

    articleInFeedEq(title, body, CheckForNewPosts.Yes);

    cy.reload();
    waitForFeedToLoad();
    articleInFeedEq(title, body);
  });

  // Cover stacking bug: article composer must appear in the same dialog, not behind it
  itMobile('new article modal is shown infront of new post modal', () => {
    cy.get('[data-cy="new-post-btn"]').click();

    cy.get('[data-cy="dialog-content"]')
      .should('be.visible')
      .and('contain.text', 'New Post')
      .and(($dialog) => {
        expect(parseInt(window.getComputedStyle($dialog[0]).zIndex, 10)).to.be.at.least(50);
      });

    cy.get('[data-cy="new-post-input"]').within(() => {
      cy.get('[data-cy="post-input-action-bar-add-article"]').should('be.visible').click();
      showArticleTitle();
    });

    cy.get('[data-cy="dialog-content"]').should('be.visible').and('contain.text', 'New Article');

    // Title field is interactable, so the article composer is in front of the post modal
    cy.get('[data-cy="new-post-input"]').within(() => {
      showArticleTitle();
      cy.get('[data-cy="article-title-input"]').click();
      cy.get('[data-cy="post-input-action-bar-publish-article"]').should('be.visible');
    });

    cy.get('[data-cy="new-post-btn"]').should(($fab) => {
      expect(parseInt(window.getComputedStyle($fab[0]).zIndex, 10)).to.be.lessThan(50);
    });

    cy.get('[data-testid="dialog-close"]').filter(':visible').click();
    cy.get('[data-cy="dialog-content"]').should('not.exist');
  });

  itMobile('can edit an article', () => {
    const title = `Editable article ${Date.now()}`;
    const body = `This article will be edited! ${Date.now()}`;
    const editedTitle = `Edited article ${Date.now()}`;
    const editedBody = `This article has been edited! ${Date.now()}`;

    createQuickArticle(title, body);
    articleInFeedEq(title, body, CheckForNewPosts.No, WaitForNewPosts.Yes);

    editArticle({ newTitle: editedTitle, newBody: editedBody, filterText: title });

    articleInFeedEq(editedTitle, editedBody);
    cy.reload();
    waitForFeedToLoad();
    articleInFeedEq(editedTitle, editedBody);
  });

  it('can edit an article to change and then remove its image', () => {
    const title = `Article with cover ${Date.now()}`;
    const body = `I can edit this article's image! ${Date.now()}`;

    createQuickArticle(title, body, true);

    cy.findFirstPostInFeedFiltered(title, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.contains(title).should('be.visible');
      cy.get('[data-cy="post-text"]').should('contain.text', body);
      cy.get('img').should('be.visible');
    });

    // Local blob URLs stay cached until reload; the unique static URL is only
    // available after a refresh, so capture that before replacing the image.
    cy.reload();
    waitForFeedToLoad();
    cy.findFirstPostInFeedFiltered(title).within(() => {
      cy.contains(title).should('be.visible');
      cy.get('img')
        .should('be.visible')
        .and(($img) => {
          expect($img.attr('src')).to.not.include('blob:');
        })
        .invoke('attr', 'src')
        .as('originalImageSrc');
    });
    // The cover comes back from Nexus's v1 file route, as bytes the browser decodes
    expectPostMediaServed(title);

    editArticle({ filterText: title, imageAction: { action: 'replace' } });

    cy.reload();
    waitForFeedToLoad();
    cy.get('@originalImageSrc').then((originalImageSrc) => {
      cy.findFirstPostInFeedFiltered(title).within(() => {
        cy.contains(title).should('be.visible');
        cy.get('img')
          .should('be.visible')
          .and(($img) => {
            expect($img.attr('src')).to.not.equal(String(originalImageSrc));
          });
      });
    });
    // This checks a second file only because the `src` changed above and the replacement fixture (mustache-edit.png)
    // has other bytes: a fixture with the first one's bytes would hash to the same URL and make this a repeat
    expectPostMediaServed(title);

    editArticle({ filterText: title, imageAction: { action: 'remove' } });

    cy.findFirstPostInFeedFiltered(title, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.contains(title).should('be.visible');
      cy.get('[data-cy="post-text"]').should('contain.text', body);
      cy.get('img').should('not.exist');
    });

    cy.reload();
    waitForFeedToLoad();
    cy.findFirstPostInFeedFiltered(title).within(() => {
      cy.contains(title).should('be.visible');
      cy.get('[data-cy="post-text"]').should('contain.text', body);
      cy.get('img').should('not.exist');
    });
  });

  it('autosaves and restores a draft post and a draft article', () => {
    const stamp = Date.now();
    const postDraft = `Autosaved post draft ${stamp}`;
    const articleTitle = `Autosaved article draft ${stamp}`;
    const articleBody = `Autosaved article body ${stamp}`;

    // Autosave a plain post draft from the home composer
    cy.get('[data-cy="home-post-input"]')
      .should('be.visible')
      .within(() => {
        cy.get('[data-cy="post-input-textarea"]').should('have.value', '').click().type(postDraft);
      });

    openDraftsMenuFromComposer('[data-cy="home-post-input"]');
    draftsDialog()
      .contains('li', postDraft)
      .should('be.visible')
      .and('contain.text', 'Autosaved on this device')
      .find('[data-cy="drafts-menu-delete"]')
      .should('not.exist');
    closeDraftsMenu();

    cy.reload();
    waitForFeedToLoad();
    cy.get('[data-cy="home-post-input"]')
      .should('be.visible')
      .find('[data-cy="post-input-textarea"]')
      .should('have.value', postDraft);

    // Switch to article mode and autosave title, body content, and header image
    cy.get('[data-cy="home-post-input"]').within(() => {
      switchToArticleMode();
      fillArticleDraftForAutosave({ title: articleTitle, body: articleBody, withCover: true });
    });

    openDraftsMenuFromComposer('[data-cy="home-post-input"]');
    draftsDialog()
      .contains('li', articleTitle)
      .should('be.visible')
      .and('contain.text', 'Autosaved on this device')
      .find('[data-cy="drafts-menu-delete"]')
      .should('not.exist');
    closeDraftsMenu();

    cy.reload();
    waitForFeedToLoad();
    cy.get('[data-cy="home-post-input"]')
      .should('be.visible')
      .within(() => {
        assertArticleDraftInComposer({ title: articleTitle, body: articleBody, withCover: true });
        clearArticleComposer();
      });

    // Clearing the composer removes the local autosave so subsequent tests start with an empty box
    openDraftsMenuFromComposer('[data-cy="home-post-input"]');
    draftsDialog()
      .should('contain.text', 'No drafts yet')
      .and('not.contain.text', 'Autosaved on this device')
      .and('not.contain.text', articleTitle);
    closeDraftsMenu();

    cy.reload();
    waitForFeedToLoad();
    cy.get('[data-cy="home-post-input"]').find('[data-cy="post-input-textarea"]').should('have.value', '');
  });

  it('can save, reopen, delete, and re-sync draft posts and articles across a fresh local session', () => {
    const stamp = Date.now();
    const postDraft = `Saved post draft ${stamp}`;
    const disposablePostDraft = `Deleted post draft ${stamp}`;
    const articleTitle = `Saved article draft ${stamp}`;
    const articleBody = `Saved article body ${stamp}`;

    savePostDraftFromDialog(postDraft).then(({ postPath: savedPostPath }) => {
      savePostDraftFromDialog(disposablePostDraft).then(({ postPath: deletedPostPath }) => {
        saveArticleDraftFromDialog({ title: articleTitle, body: articleBody, withCover: true }).then(
          ({ postPath: savedArticlePath, coverPath: savedCoverPath }) => {
            expect(savedCoverPath, 'saved article cover path').to.be.a('string');

            // Reopen the saved draft post from the Drafts menu
            reopenDraftInNewPostDialog(postDraft, () => {
              cy.get('[data-cy="post-input-textarea"]').should('have.value', postDraft);
            });

            // Reopen the saved draft article and verify title, body content, and header image
            reopenDraftInNewPostDialog(articleTitle, () => {
              assertArticleDraftInComposer({ title: articleTitle, body: articleBody, withCover: true });
            });

            // Delete a saved draft from the Drafts menu
            deleteDraftFromNewPostMenu(disposablePostDraft, deletedPostPath);

            // Wipe the local IndexedDB database and reload to force re-sync from the homeserver
            cy.intercept('GET', `**${savedPostPath}`).as('resyncedPostDraft');
            cy.intercept('GET', `**${savedArticlePath}`).as('resyncedArticleDraft');
            cy.intercept('GET', `**${savedCoverPath}`).as('resyncedArticleCover');

            wipeAppIndexedDb();
            cy.reload();
            waitForFeedToLoad();

            cy.wait('@resyncedPostDraft').its('response.statusCode').should('eq', 200);
            cy.wait('@resyncedArticleDraft').its('response.statusCode').should('eq', 200);
            cy.wait('@resyncedArticleCover').its('response.statusCode').should('eq', 200);

            // Confirm the deleted draft stays gone while the saved post and article drafts restored
            cy.get('[data-cy="new-post-btn"]').click();
            openDraftsMenuFromComposer('[data-cy="new-post-input"]');
            draftsDialog()
              .should('contain.text', postDraft)
              .and('contain.text', articleTitle)
              .and('not.contain.text', disposablePostDraft);
            closeDraftsMenu();
            cy.get('[data-cy="new-post-input"]')
              .closest('[data-cy="dialog-content"]')
              .children('[data-testid="dialog-close"]')
              .click();
            cy.get('[data-cy="dialog-content"]').should('not.exist');

            reopenDraftInNewPostDialog(postDraft, () => {
              cy.get('[data-cy="post-input-textarea"]').should('have.value', postDraft);
            });

            reopenDraftInNewPostDialog(articleTitle, () => {
              assertArticleDraftInComposer({ title: articleTitle, body: articleBody, withCover: true });
            });

            // Clean up saved drafts so later tests in this spec run against a clean account
            deleteDraftFromNewPostMenu(postDraft, savedPostPath);
            deleteDraftFromNewPostMenu(articleTitle, savedArticlePath, savedCoverPath);
          },
        );
      });
    });
  });

  it('can view and navigate a reply thread', () => {
    const stamp = Date.now();
    const root = `Thread root ${stamp}`;
    const level1 = `Thread level 1 ${stamp}`;
    const level2 = `Thread level 2 ${stamp}`;
    const level3 = `Thread level 3 ${stamp}`;
    const quickReply = `Thread quick reply ${stamp}`;

    createQuickPost(root);
    replyToPost({ replyContent: level1, filterText: root });

    // After the reply, the feed card contains the root text and the reply text.
    cy.findFirstPostInFeedFiltered(root, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.contains('[data-cy="post-text"]', root).click();
    });
    cy.location('pathname').should('include', '/post/');
    cy.get('[data-cy="single-post-card"]').should('contain.text', root);
    cy.get('[data-cy="post-page-title"]').should('contain.text', 'Post by').and('contain.text', username);

    replyOnThread(level1, level2);
    replyOnThread(level2, level3);
    expectPostTextOrder([root, level1, level2, level3]);

    // One nested reply starts expanded. Collapse hides the chain; expand brings it back.
    threadReplyControl(level1, '[data-cy="thread-expand-toggle"][aria-label="Collapse all replies"]').click();
    cy.get(VISIBLE_POST_TEXT).should('not.contain.text', level2).and('not.contain.text', level3);
    cy.contains(VISIBLE_POST_TEXT, level1).should('be.visible');
    threadReplyControl(level1, '[data-cy="thread-expand-toggle"][aria-label="Expand all replies"]').click();
    cy.contains(VISIBLE_POST_TEXT, level2).should('be.visible');
    cy.contains(VISIBLE_POST_TEXT, level3).should('be.visible');

    cy.contains(VISIBLE_POST_TEXT, level3).click();
    cy.location('pathname').should('include', '/post/');
    cy.get('[data-cy="post-page-title"]').should('contain.text', 'Reply by').and('contain.text', username);
    cy.get('[data-cy="post-breadcrumb"]').should('be.visible');
    cy.get('[data-cy="breadcrumb-item-0"]').should('contain.text', username);
    // Root, level 1, level 2 and level 3 is more than three ancestors, so the middle is an ellipsis.
    cy.get('[data-cy="breadcrumb-ellipsis-trigger"]').should('be.visible').click();
    // The dropdown holds the ancestors between the root and the last two: here only level 1.
    cy.get('[data-cy="breadcrumb-dropdown-content"]')
      .should('be.visible')
      .find('[data-cy="breadcrumb-dropdown-item"]')
      .should('have.length', 1)
      .and('contain.text', username)
      .click();
    cy.get('[data-cy="single-post-card"]').should('contain.text', level1);

    cy.get('[data-cy="breadcrumb-item-0"]').click();
    cy.get('[data-cy="single-post-card"]').should('contain.text', root);
    cy.get('[data-cy="post-page-title"]').should('contain.text', 'Post by');
    cy.get('[data-cy="post-breadcrumb"]').should('not.exist');

    // The hidden feed under the post overlay has its own quick reply on the same post.
    cy.get('[data-cy="quick-reply"]').filter(':visible').should('have.length', 1).as('postQuickReply');
    cy.get('@postQuickReply')
      .find('[data-cy="quick-reply-textarea"]')
      .filter(':visible')
      .should('have.length', 1)
      .click()
      .type(quickReply);
    cy.intercept('PUT', '**/pub/social/v1/posts/**').as('quickReplyCreated');
    cy.get('@postQuickReply')
      .find('[data-cy="post-input-action-bar-reply"]')
      .should('be.visible')
      .and('not.be.disabled')
      .click();
    cy.wait('@quickReplyCreated').its('response.statusCode').should('eq', 201);
    cy.contains(VISIBLE_POST_TEXT, quickReply).should('be.visible');
    expectPostTextOrder([root, level1, quickReply]);

    // Each page layout also renders a MobileHeader logo (`lg:hidden`), and the feed under the overlay is hidden.
    cy.get('[data-cy="header-logo"]:visible').should('have.length', 1).click();
    cy.location('pathname').should('eq', '/home');
  });

  // Regression for https://github.com/pubky/pubky-app/issues/993
  it('see new posts button does not appear after deleting new post that has a reply', () => {
    const postContent = `Delete me after a reply ${Date.now()}`;
    const replyContent = `Reply that should not resurrect the post ${Date.now()}`;

    createQuickPost(postContent);
    cy.get('@postCreated')
      .its('request.url')
      .then((url: string) => postIdFromWriteUrl(url))
      .as('deletedPostId', { type: 'static' });
    cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.No, WaitForNewPosts.Yes);
    replyToPost({ replyContent, filterText: postContent });
    deletePost({ filterText: postContent });

    // The feed stays loaded, as in the issue. Deleting drops the post from the local stream, so the
    // head poll (`end` without `start`; ascending reply pages also send `end`) starts below it and
    // Nexus, which keeps a post with replies as a deleted entry, offers it as new. That offer is
    // what surfaced the "see new posts" button and the deleted card with its reply.
    cy.intercept('GET', '**/v1/stream/posts/keys*', (req) => {
      const { start, end, source } = req.query;
      if (end !== undefined && start === undefined && source !== 'post_replies') {
        req.alias = 'streamHeadPoll';
      }
    });
    headPollTimeout().then((timeout) => {
      cy.get<string>('@deletedPostId').then((postId) => waitForHeadPollOffering(postId, timeout));
      // The next poll starts only after the app has handled the offering one.
      cy.wait('@streamHeadPoll', { timeout });
    });

    cy.get('[data-cy="new-posts-button"]').should('not.exist');
    cy.get('[data-cy="timeline-container"]').should('not.contain.text', replyContent);
  });

  // https://github.com/pubky/pubky-app/issues/416
  itMobile('can navigate back to feed from post view', () => {
    cy.viewport(Cypress.config('viewportWidth'), 640);

    const filler = `Scroll anchor ${Date.now()}`;
    [0, 1, 2, 3].forEach((index) => {
      createQuickPost(`${filler} ${index}`);
    });
    cy.findFirstPostInFeedFiltered(`${filler} 3`, CheckForNewPosts.No, WaitForNewPosts.Yes);

    // Scroll the card below the sticky header ourselves and record where the feed sits, so the
    // click does not move the page again before the post opens.
    cy.get('[data-cy="timeline-posts"]')
      .find('[data-cy="post-card"]')
      .eq(3)
      .find('[data-cy="post-text"]')
      .first()
      .as('openedPostText')
      .scrollIntoView({ offset: { top: -250, left: 0 } })
      .should('be.visible');
    cy.window().its('scrollY').should('be.greaterThan', 0).as('feedScrollY', { type: 'static' });
    cy.get('@openedPostText').click({ scrollBehavior: false });

    cy.location('pathname').should('include', '/post/');
    cy.get('[data-cy="single-post-card"]').should('be.visible');

    cy.go('back');
    cy.location('pathname').should('eq', '/home');
    // Within 1px: scrollY can be fractional at some device pixel ratios.
    cy.get<number>('@feedScrollY').then((feedScrollY) => {
      cy.window().its('scrollY').should('be.closeTo', feedScrollY, 1);
    });

    cy.viewport(Cypress.config('viewportWidth'), Cypress.config('viewportHeight'));
  });

  // TODO: https://github.com/pubky/pubky-app/issues/2900
  // The mixed image+file post intermittently fails to create until file IDs are unique.
  it.skip('can filter the feed by post kind', () => {
    cy.viewport(Cypress.config('viewportWidth'), Cypress.config('viewportHeight'));
    applyContentFilter('All');

    const stamp = Date.now();
    const shortPost = `Kind short ${stamp}`;
    const articleTitle = `Kind article ${stamp}`;
    const articleBody = `Article body mentioning https://example.com/article-${stamp}`;
    const imagePost = `Kind image ${stamp}`;
    const videoPost = `Kind video ${stamp}`;
    const linkPost = `Kind link ${stamp}`;
    const filePost = `Kind file ${stamp}`;
    const mixedLinkPost = `Kind mixedlink ${stamp}`;
    const mixedImagePost = `Kind mixedimage ${stamp}`;

    // A raw URL is shown as its host, so each post is found by a verbatim marker.
    createQuickPost(shortPost);
    createQuickArticle(articleTitle, articleBody);
    createQuickPostWithImage(imagePost);
    createQuickPost(`${videoPost} https://www.youtube.com/watch?v=dQw4w9WgXcQ`);
    createQuickPost(`${linkPost} https://example.com/e2e-${stamp}`);
    submitHomePost(filePost, pdfAttachment);
    submitHomePost(`${mixedLinkPost} https://example.com/mixed-${stamp}`, imageFixturePath());
    submitHomePost(mixedImagePost, [imageFixturePath(), pdfAttachment]);

    applyContentFilter('All');
    [shortPost, articleTitle, imagePost, videoPost, linkPost, filePost, mixedLinkPost, mixedImagePost].forEach(
      (text) => {
        expectTimelineContains(text);
      },
    );

    applyContentFilter('Posts');
    expectTimelineContains(shortPost);
    [articleTitle, imagePost, videoPost, linkPost, filePost, mixedLinkPost, mixedImagePost].forEach((text) => {
      expectTimelineOmits(text);
    });

    applyContentFilter('Articles');
    expectTimelineContains(articleTitle);
    expectTimelineOmits(shortPost);
    expectTimelineOmits(linkPost);

    applyContentFilter('Images');
    expectTimelineContains(imagePost);
    expectTimelineContains(mixedImagePost);
    expectTimelineOmits(mixedLinkPost);
    expectTimelineOmits(filePost);
    expectTimelineOmits(shortPost);

    applyContentFilter('Videos');
    expectTimelineContains(videoPost);
    expectTimelineOmits(linkPost);
    expectTimelineOmits(imagePost);

    applyContentFilter('Links');
    expectTimelineContains(linkPost);
    expectTimelineContains(mixedLinkPost);
    expectTimelineOmits(videoPost);
    expectTimelineOmits(articleTitle);
    expectTimelineOmits(imagePost);

    applyContentFilter('Files');
    expectTimelineContains(filePost);
    expectTimelineOmits(mixedImagePost);
    expectTimelineOmits(imagePost);
    expectTimelineOmits(shortPost);

    applyContentFilter('All');
  });

  it('prompts to sign in again when homeserver responds 401 to creating new post', () => {
    const postContent = `This post is rejected as unauthenticated! ${Date.now()}`;
    cy.intercept('PUT', '**/pub/social/v1/posts/**', { statusCode: 401 }).as('postUnauthorized');

    cy.get('[data-cy="home-post-input"]').within(() => {
      cy.get('[data-cy="post-input-textarea"]').type(postContent);
      cy.get('[data-cy="post-input-action-bar-post"]').click();
    });
    cy.wait('@postUnauthorized');

    expectSessionExpiredWithoutRetryLoop('@postUnauthorized');
    cy.get('[data-cy="home-post-input"]').find('[data-cy="post-input-textarea"]').should('have.value', postContent);
    cy.get('[data-cy="timeline-posts"]').should('not.contain.text', postContent);

    restoreSessionByReload();
  });

  itMobile('prompts to sign in again when homeserver responds 401 to creating new article', () => {
    const title = `Unauthenticated article ${Date.now()}`;
    const body = `This article is rejected as unauthenticated! ${Date.now()}`;
    cy.intercept('PUT', '**/pub/social/v1/posts/**', { statusCode: 401 }).as('articleUnauthorized');

    cy.get('[data-cy="home-post-input"]').within(() => {
      cy.get('[data-cy="post-input-textarea"]').click();
      switchToArticleMode();
      fillArticleFields({ title, body });
      cy.get('[data-cy="post-input-action-bar-publish-article"]').should('not.be.disabled').click();
    });
    cy.wait('@articleUnauthorized');

    expectSessionExpiredWithoutRetryLoop('@articleUnauthorized');
    cy.get('[data-cy="home-post-input"]').within(() => {
      cy.get('[data-cy="article-title-input"]').should('have.value', title);
      cy.get('[data-cy="article-markdown-textarea"]').filter(':visible').should('have.value', body);
    });
    cy.get('[data-cy="timeline-posts"]').should('not.contain.text', title);

    restoreSessionByReload();
  });

  // TODO: https://github.com/pubky/pubky-app/issues/2890
  // usePostTags still shows the generic 'Could not add tag' toast for a 401, so the session-expired
  // prompt never appears. Re-enable once tag writes show the session-expired prompt.
  it.skip('prompts to sign in again when homeserver responds 401 to tagging a post', () => {
    const postContent = `This post will be tagged while unauthenticated! ${Date.now()}`;
    const tag = 'unauthed';
    createQuickPost(postContent);

    cy.intercept('PUT', '**/pub/social/v1/tags/**', { statusCode: 401 }).as('tagUnauthorized');
    cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-tag-add-button"]').filter(':visible').click();
      cy.get('[data-cy="add-tag-input"]').filter(':visible').type(`${tag}{enter}`);
    });
    cy.wait('@tagUnauthorized');

    expectSessionExpiredWithoutRetryLoop('@tagUnauthorized');
    // A failed tag is rolled back from the post; the tag input clears on submit, failed or not.
    cy.findFirstPostInFeedFiltered(postContent).within(() => {
      cy.get(`[data-cy="post-tag"][data-tag-label="${tag}"]`).should('not.exist');
    });

    restoreSessionByReload();
  });

  it('warns that storage is full and keeps the draft when homeserver responds 507 to a new post', () => {
    const postContent = `This post does not fit in storage! ${Date.now()}`;
    cy.intercept('PUT', '**/pub/social/v1/posts/**', { statusCode: 507 }).as('postInsufficientStorage');

    cy.get('[data-cy="home-post-input"]').within(() => {
      cy.get('[data-cy="post-input-textarea"]').type(postContent);
      cy.get('[data-cy="post-input-action-bar-post"]').click();
    });
    cy.wait('@postInsufficientStorage');

    cy.get('[data-cy="toast"]')
      .filter(':visible')
      .should('contain.text', 'You have reached your storage limit. Contact support to request more space.');
    // 507 is not retryable
    cy.get('@postInsufficientStorage.all').should('have.length', 1);
    cy.get('[data-cy="home-post-input"]').find('[data-cy="post-input-textarea"]').should('have.value', postContent);
    cy.get('[data-cy="timeline-posts"]').should('not.contain.text', postContent);
  });

  it('keeps the quick reply draft when the reply is rolled back', () => {
    const postContent = `This post gets a reply that fails! ${Date.now()}`;
    const replyContent = `This reply never reaches the homeserver! ${Date.now()}`;
    createQuickPost(postContent);

    cy.findFirstPostInFeedFiltered(postContent, CheckForNewPosts.No, WaitForNewPosts.Yes).within(() => {
      cy.get('[data-cy="post-text"]').click();
    });
    cy.location('pathname').should('contain', '/post/');
    cy.get('[data-cy="single-post-card"]').should('contain.text', postContent);

    cy.intercept('PUT', '**/pub/social/v1/posts/**', { statusCode: 500 }).as('replyFailed');
    // The hidden feed under the post overlay has its own quick reply on the same post.
    cy.get('[data-cy="quick-reply"]').filter(':visible').should('have.length', 1).as('postQuickReply');
    cy.get('@postQuickReply')
      .find('[data-cy="quick-reply-textarea"]')
      .filter(':visible')
      .should('have.length', 1)
      .click()
      .type(replyContent);
    cy.get('@postQuickReply')
      .find('[data-cy="post-input-action-bar-reply"]')
      .should('be.visible')
      .and('not.be.disabled')
      .click();

    cy.get('[data-cy="toast"]').filter(':visible').should('contain.text', 'Could not post reply. Try again.');
    // homeserver writes retry a 500 twice before giving up
    cy.get('@replyFailed.all').should('have.length', 3);
    // the first reply flips the thread's reply list 0 -> 1 -> 0 on rollback; the composer must survive it
    cy.get('@postQuickReply')
      .find('[data-cy="quick-reply-textarea"]')
      .filter(':visible')
      .should('have.value', replyContent);

    cy.visit('/home');
    waitForFeedToLoad();
  });

  //todo: implement once retaining scroll position is implemented, see https://github.com/pubky/franky/issues/416
  it.skip('can navigate back to feed from post view');
});
