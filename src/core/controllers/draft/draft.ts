import { DraftApplication } from '@/application/draft/draft';
import { captureViewerSession } from '@/controllers/tag/tag-cache.utils';
import { Logger } from '@/libs/logger/logger';
import { DRAFT_AUTOSAVE_ID, type DraftModelSchema } from '@/models/draft/draft.schema';
import { DraftNormalizer } from '@/pipes/draft/draft.normalizer';
import type { Draft, DraftContent, DraftTarget } from '@/pipes/draft/draft.types';
import { useAuthStore } from '@/stores/auth/auth.store';

export class DraftController {
  private constructor() {}

  static async getAll(): Promise<Draft[]> {
    return DraftApplication.getAll();
  }

  static async getAutosave(): Promise<Draft | null> {
    return DraftApplication.get(DRAFT_AUTOSAVE_ID);
  }

  static isEmpty(content: DraftContent): boolean {
    return DraftNormalizer.isEmpty(content);
  }

  static canLoad(draft: Draft, target: DraftTarget): boolean {
    return DraftNormalizer.canLoad(draft, target);
  }

  static async commitUpdateAutosave(content: DraftContent): Promise<void> {
    await DraftApplication.persist(DRAFT_AUTOSAVE_ID, content);
  }

  static async commitDeleteAutosave(): Promise<void> {
    await DraftApplication.commitDelete(DRAFT_AUTOSAVE_ID);
  }

  static async commitCreate(content: DraftContent): Promise<string> {
    const id = crypto.randomUUID();
    await this.save(id, content);
    return id;
  }

  static async commitUpdate(id: string, content: DraftContent): Promise<void> {
    await this.save(id, content);
  }

  /** Deletes a saved draft here and, for a signed-in user, on the homeserver. */
  static async commitDelete(id: string): Promise<void> {
    const pubky = useAuthStore.getState().currentUserPubky;
    await DraftApplication.commitDelete(id, pubky ? { pubky, isCurrent: captureViewerSession() } : undefined);
  }

  /**
   * Resolves once the draft is stored here. The homeserver copy is written in the background: a
   * failure leaves the draft on this device and is only logged, and the next save writes it again.
   */
  private static async save(id: string, content: DraftContent): Promise<void> {
    const trimmed: DraftModelSchema[] = await DraftApplication.persist(id, content);
    const pubky = useAuthStore.getState().currentUserPubky;
    if (!pubky) return;
    DraftApplication.sync({ id, trimmed, pubky, isCurrent: captureViewerSession() }).catch((error: unknown) =>
      Logger.warn('[DraftController] The draft stays on this device: the homeserver copy failed', { id, error }),
    );
  }
}
