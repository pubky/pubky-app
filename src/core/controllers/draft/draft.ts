import { DraftApplication } from '@/application/draft/draft';
import { captureViewerSession } from '@/controllers/tag/tag-cache.utils';
import { Logger } from '@/libs/logger/logger';
import { DRAFT_AUTOSAVE_ID, type DraftTrimCandidate } from '@/models/draft/draft.schema';
import { DraftNormalizer } from '@/pipes/draft/draft.normalizer';
import type { Draft, DraftContent, DraftTarget } from '@/pipes/draft/draft.types';
import { useAuthStore } from '@/stores/auth/auth.store';

export class DraftController {
  private constructor() {}

  static async getAll(): Promise<Draft[]> {
    return DraftApplication.getAll();
  }

  static async getAutosaveToRestore(): Promise<Draft | null> {
    return DraftApplication.getAutosaveToRestore();
  }

  static isEmpty(content: DraftContent): boolean {
    return DraftNormalizer.isEmpty(content);
  }

  static canLoad(draft: Draft, target: DraftTarget): boolean {
    return DraftNormalizer.canLoad(draft, target);
  }

  static isSameContent(a: DraftContent, b: DraftContent): boolean {
    return DraftNormalizer.isSameContent(a, b);
  }

  /** In the background: the drafts other devices saved since this device last fetched. */
  static async fetchDrafts(): Promise<void> {
    const pubky = useAuthStore.getState().currentUserPubky;
    if (!pubky) return;
    await DraftApplication.fetchDrafts(pubky, { isCurrent: captureViewerSession() }).catch((error: unknown) =>
      Logger.warn('[DraftController] Could not fetch drafts', { error }),
    );
  }

  /** Only a save that would discard work needs a fresh list before asking for consent. */
  static async getOrFetchOverflow(id: string | null): Promise<DraftTrimCandidate[] | null> {
    const pubky = useAuthStore.getState().currentUserPubky;
    const isCurrent = this.captureSignedIn();
    if (!pubky || !isCurrent) return null;
    const local = await DraftApplication.getOverflow(id);
    if (!isCurrent()) return null;
    if (!local.length) return local;
    await DraftApplication.fetchDrafts(pubky, { isCurrent, requireComplete: true });
    return isCurrent() ? DraftApplication.getOverflow(id) : null;
  }

  /** `isCurrent` comes from `captureSignedIn` when the write is queued, not when its turn comes. */
  static async commitUpdateAutosave(content: DraftContent, isCurrent: (() => boolean) | null): Promise<void> {
    if (isCurrent?.()) await DraftApplication.persist(DRAFT_AUTOSAVE_ID, content, isCurrent);
  }

  static async commitDeleteAutosave(isCurrent: (() => boolean) | null): Promise<void> {
    // Queued signed out or signing out, it still deletes: a sign-out may leave the local database (a tab-only one)
    if (!isCurrent || isCurrent()) await DraftApplication.commitDelete(DRAFT_AUTOSAVE_ID);
  }

  /** The new draft's id, or null when nothing was saved: the session is gone or the selection changed. */
  static async commitCreate(content: DraftContent, trim: DraftTrimCandidate[] = []): Promise<string | null> {
    const id = crypto.randomUUID();
    return (await this.save(id, content, trim)) ? id : null;
  }

  /** False when nothing was saved: the session is gone or the selection changed. */
  static async commitUpdate(id: string, content: DraftContent, trim: DraftTrimCandidate[] = []): Promise<boolean> {
    return this.save(id, content, trim);
  }

  /**
   * Deletes a saved draft here and, for a signed-in user, on the homeserver. With an account but no
   * session, or during a sign-out, it deletes nothing: deleted here only, the homeserver copy would come
   * back on the next fetch.
   */
  static async commitDelete(id: string): Promise<void> {
    const pubky = useAuthStore.getState().currentUserPubky;
    if (!pubky) return DraftApplication.commitDelete(id);
    // The account, not the session: a session restored meanwhile must not leave the homeserver copy behind
    const isCurrent = this.captureSignedIn();
    if (isCurrent) await DraftApplication.commitDelete(id, { pubky, isCurrent });
  }

  /**
   * Resolves once the draft is stored here. The homeserver copy is written in the background: a
   * failure leaves the draft on this device and is only logged, and the next save writes it again.
   */
  private static async save(id: string, content: DraftContent, trim: DraftTrimCandidate[]): Promise<boolean> {
    const pubky = useAuthStore.getState().currentUserPubky;
    const isCurrent = this.captureSignedIn();
    if (!pubky || !isCurrent) return false;
    // The user may have left the prompt open while another device freed a slot or edited a draft.
    // The save transaction rejects a selection that no longer matches the refreshed rows.
    if (trim.length) {
      await DraftApplication.fetchDrafts(pubky, { isCurrent, requireComplete: true });
      if (!isCurrent()) return false;
    }
    const trimmed = await DraftApplication.persist(id, content, isCurrent, trim);
    if (!trimmed || !isCurrent()) return false;
    DraftApplication.sync({ id, trimmed, pubky, isCurrent }).catch((error: unknown) =>
      Logger.warn('[DraftController] The draft stays on this device: the homeserver copy failed', { id, error }),
    );
    return true;
  }

  /**
   * The local database is the signed-in account's: with no session, or a sign-out under way, nothing is
   * written, and a write is dropped when the account changes before it lands (the autosave of a
   * composer that unmounts during a sign-out). It compares the account, not the session: a session
   * restored or upgraded for the same account keeps the writes waiting.
   */
  static captureSignedIn(): (() => boolean) | null {
    const { currentUserPubky, session, isLoggingOut } = useAuthStore.getState();
    if (!currentUserPubky || !session || isLoggingOut) return null;
    return () => {
      const current = useAuthStore.getState();
      return current.currentUserPubky === currentUserPubky && !current.isLoggingOut;
    };
  }
}
