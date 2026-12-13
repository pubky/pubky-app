import { buildFeed, type Built, type Feed } from 'pubky-social-specs';
import type { TFeedCreateParams } from '@/controllers/feed/feed.types';
import { ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import type { Pubky } from '@/models/models.types';
import { toStoredPostKind } from '@/pipes/post/post.kind';
import { toSpecsValidationError } from '@/pipes/specs.errors';
import { normalizeTagList } from './feed.utils';
import { FeedValidators } from './feed.validators';

export type TFeedNormalizerInput = {
  params: TFeedCreateParams;
  userId: Pubky;
};

/**
 * What a refused feed says of itself in the error, which is logged and sent to Sentry: its filter
 * without a feed of external resources' types and saved search filters, whose values are the owner's
 * own (a point and its place's name, a category, an identifier, ingredients). How many types it lists
 * and which filters it set are enough to place the refusal (`docs/sentry.md`).
 */
function toRefusalContext({ params, userId }: TFeedNormalizerInput): Record<string, unknown> {
  const { resource_types: types, resource_filters: filters, ...rest } = params;
  return {
    params: rest,
    userId,
    ...(params.target === 'resources'
      ? { resourceTypeCount: types?.length ?? 0, filterNames: Object.keys(filters ?? {}) }
      : {}),
  };
}

export class FeedNormalizer {
  private constructor() {}

  /**
   * The private feed object for `params`: `buildFeed` derives the id from the filter alone
   * (reach, layout, sort, content, tags, domain tags, target), so a rename or a new icon keeps the
   * id and an edited filter moves the feed. A feed of external resources passes `target`, which
   * gives it its own id, and its saved search filters, which give it another (none keeps the id it
   * had); posts pass none, so a post feed keeps the id it always had. Tag lists are folded here and by the package; an empty list
   * is left out, which the package requires. The content kind crosses the local vocabulary once
   * (`short` → `note`, `long` → `article`) so a caller holding a stream kind cannot store a 0.x name.
   */
  static to({ params, userId }: TFeedNormalizerInput): Built<Feed> {
    const tags = normalizeTagList(params.tags);
    const domainTags = normalizeTagList(params.domain_tags);
    const content = params.content === null ? null : toStoredPostKind(params.content);
    if (params.content !== null && content === null) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, `Unsupported feed content kind: ${params.content}`, {
        service: ErrorService.SocialSpecs,
        operation: 'buildFeed',
        context: toRefusalContext({ params, userId }),
      });
    }

    try {
      return buildFeed(userId, {
        name: params.name.trim(),
        // Single chokepoint for create + update: a bad icon degrades to the default instead of
        // failing the whole feed write.
        icon: FeedValidators.sanitizeIcon(params.icon),
        reach: params.reach,
        layout: params.layout,
        sort: params.sort,
        content,
        tags: tags.length > 0 ? tags : null,
        domain_tags: domainTags.length > 0 ? domainTags : null,
        // A feed of external resources keeps its schema.org types where a post feed keeps its post kind
        // and its search filters (`filters`), which only it has
        ...(params.target === 'resources'
          ? {
              target: params.target,
              content: params.resource_types?.length ? params.resource_types.join(',') : null,
              ...(params.resource_filters ? { filters: params.resource_filters } : {}),
            }
          : {}),
      });
    } catch (error) {
      throw toSpecsValidationError(error, 'buildFeed', toRefusalContext({ params, userId }));
    }
  }
}
