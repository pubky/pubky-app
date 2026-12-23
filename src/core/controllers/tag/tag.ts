import { TagApplication } from '@/application/tag/tag';
import type { TTagEventParams } from '@/controllers/tag/tag.types';
import { captureSessionWriteAccess, captureViewerSession } from '@/controllers/tag/tag-cache.utils';
import { TagNormalizer } from '@/pipes/tag/tag.normalizer';
import type { TViewerTagMutationsParams } from '@/services/local/tag/tag.types';

export class TagController {
  private constructor() {}

  static getViewerMutations(params: TViewerTagMutationsParams) {
    return TagApplication.getViewerMutations(params);
  }

  /**
   * Create a tag
   * @param params - Parameters object
   * @param params.targetId - ID of the post or user to tag
   * @param params.label - Tag label
   * @param params.taggerId - ID of the user adding the tag
   */
  static async commitCreate(params: TTagEventParams) {
    const tag = TagNormalizer.from(params);

    await TagApplication.commitCreate({ tagList: [tag], isCurrent: captureViewerSession() });
  }

  /** `onBeforeWrite` gets the hash of the tag file right before it is sent, and not at all when the tag exists. */
  static async commitCreatePreservingExisting(
    params: TTagEventParams,
    onBeforeWrite?: (tagDocumentSha256: string) => Promise<void>,
  ) {
    const results = await TagApplication.commitCreate({
      tagList: [TagNormalizer.from(params)],
      isCurrent: captureViewerSession(),
      preserveExisting: true,
      onBeforeWrite,
    });
    return results?.[0];
  }

  static async materializeForDelete(params: TTagEventParams): Promise<void> {
    await TagApplication.materializeForDelete({ ...params, isCurrent: captureViewerSession() });
  }

  /** Resolves `false` when nothing was removed, for example because the session changed meanwhile. */
  static async commitDeleteIfUnchanged(params: TTagEventParams, expectedHash: string): Promise<boolean> {
    const { tagUrl, label, taggerId, taggedId, taggedKind } = TagNormalizer.from(params);
    return TagApplication.commitDeleteIfUnchanged(
      {
        tagUrl,
        label,
        taggerId,
        taggedId,
        taggedKind,
        isCurrent: captureViewerSession(),
        canWrite: captureSessionWriteAccess(),
      },
      expectedHash,
    );
  }

  /**
   * Delete a tag
   * @param params - Parameters object
   * @param params.targetId - ID of the post or user
   * @param params.label - Tag label to remove
   * @param params.taggerId - ID of the user removing the tag
   */
  static async commitDelete(params: TTagEventParams) {
    // Only the label validation is used: the application resolves which tag file to delete.
    const { label, taggerId, taggedId, taggedKind } = TagNormalizer.from(params);

    await TagApplication.commitDelete({
      taggedId,
      label,
      taggedKind,
      taggerId,
      isCurrent: captureViewerSession(),
      canWrite: captureSessionWriteAccess(),
    });
  }
}
