import { matchSingleCollectionRoute } from '@/app/routes';
import { isExternalParentUri } from '@/libs/post/externalParent';
import { removeTracking } from '@/libs/post/linkRules';
import { getAppLinkReference, isRunningHostUrl } from '@/libs/pubkyApp/appLink';
import { getPubkyAppPostId } from '@/libs/pubkyApp/pubkyAppTarget';
import { isPubkyIdentifier, isValidPostCompositeId } from '@/libs/utils/utils';
import type { Pubky } from '@/models/models.types';
import { buildCompositeId, parsePubkyUri } from '@/models/models.utils';
import type { Validation } from '../../../messages/en-US.json';

/** A message of the `Validation` namespace by its catalog path, as `useLocalizedManualError` takes it. */
type TValidationMessageKey = `Validation.${keyof typeof Validation}`;

type TAddContentRefusal = { type: 'invalid'; message: string; messageKey: TValidationMessageKey };

/** What pasted text adds: a Pubky post, a link (as written), or nothing, with the reason. */
export type AddContentInput =
  { type: 'post'; compositeId: string } | { type: 'link'; uri: string } | TAddContentRefusal;

/**
 * Why pasted text adds nothing. `message` is the sentence the schema authors, which the form's
 * resolver translates by its English (`docs/localization.md`, "Form validation"); `messageKey` is the
 * same sentence in the catalog, for the form to set it by key.
 */
const REFUSALS = {
  onlyPosts: {
    type: 'invalid',
    message: 'Only Pubky posts can be added.',
    messageKey: 'Validation.onlyPubkyPostsCanBeAdded',
  },
  invalidUrl: { type: 'invalid', message: 'Enter a valid URL.', messageKey: 'Validation.enterAValidUrl' },
  collection: {
    type: 'invalid',
    message: 'Collection can not be added to a collection.',
    messageKey: 'Validation.collectionCanNotBeAddedToACollection',
  },
  invalidPostUrl: {
    type: 'invalid',
    message: 'Enter a valid post URL.',
    messageKey: 'Validation.enterAValidPostUrl',
  },
} as const satisfies Record<string, TAddContentRefusal>;

/**
 * Reads the text pasted into "Add Post": a Pubky post, by its link on the host the app runs on
 * (`https://…/post/{author}/{id}`, `getAppLinkReference`) or its `pubky://` reference, adds the post;
 * any other web link adds the link, as written but without its tracking parameters (`removeTracking`),
 * as an external resource (a post link on another host included). Refused: text that is no URL, a
 * collection (`/collections/{author}/{id}`), a profile or a post link still being typed on this app's
 * host, and any other Pubky object (a file, a profile, another app's object: `getPubkyAppPostId`).
 * Runs on every keystroke, so it never throws.
 */
export function parseAddContentInput(value: string): AddContentInput {
  // A phone keyboard may capitalise the scheme (`Https://`): links are spelled with it in lower case.
  const input = value.trim().replace(/^https?:/i, (scheme) => scheme.toLowerCase());

  const appLink = getAppLinkReference(input);
  if (appLink?.kind === 'post') return { type: 'post', compositeId: appLink.compositeId };
  if (appLink) return REFUSALS.onlyPosts;

  if (parsePubkyUri(input)) {
    // A post of pubky.app's own trees only: another app's `posts/<id>` is no post of the same id.
    const compositeId = getPubkyAppPostId(input);
    return compositeId && isValidPostCompositeId(compositeId) ? { type: 'post', compositeId } : REFUSALS.onlyPosts;
  }

  const url = /^https?:\/\//.test(input) && isExternalParentUri(input) ? toUrl(input) : null;
  if (!url) return REFUSALS.invalidUrl;
  // A collection or a post link being typed is the app's own route; elsewhere the same path is a link.
  if (!isRunningHostUrl(url)) return { type: 'link', uri: removeTracking(input) };

  const { pathname } = url;
  const collection = matchSingleCollectionRoute(pathname);
  if (
    collection &&
    isValidPostCompositeId(buildCompositeId({ pubky: collection.userId as Pubky, id: collection.postId }))
  ) {
    return REFUSALS.collection;
  }

  const segments = pathname.split('/').filter(Boolean);
  if (segments[0] === 'post' && isPubkyIdentifier(segments[1] ?? '')) {
    return REFUSALS.invalidPostUrl;
  }

  return { type: 'link', uri: removeTracking(input) };
}

function toUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}
