import { buildHasLocalIndex } from '@/config/nexus';
import { IndexerController } from '@/controllers/indexer/indexer';
import { ReadSourceController } from '@/controllers/read-source/read-source';
import { getStreamRespectPageVisibility } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';
import { selectAccountUserPubky } from '@/stores/auth/auth.selectors';
import { useAuthStore } from '@/stores/auth/auth.store';

/**
 * Runs the local index while it is a read source (`ReadSourceController`): the signed-in account's, and a visitor's,
 * with no scope, otherwise. While Nexus alone reads, none runs and the account's database stays for the next switch.
 * The account's read source choice applies from the moment its session is known.
 *
 * - Runs the account's index while its session is in the auth store or being restored, so the pages a reload opens
 *   read what the account's index stored rather than a visitor's answers. Until the session is back the index only
 *   answers those pages (`IndexerService` holds it), so the restore never waits behind its crawl. A restore that
 *   failed for now is retried, so the account's index keeps running through it, opened once however slow the restore.
 *   A browser
 *   without an account, or one whose session needs a new sign-in, runs the visitor's, so shared posts and profiles
 *   render signed out; the switch to an account deletes it. An account held behind the social v1 migration gate runs none: every page then
 *   shows the gate, which reads nothing from an index, and a visitor's started there would only be deleted when the
 *   gate passes.
 * - Pauses it while the tab is hidden, under the same visibility setting as the stream poller, and resumes it when
 *   the tab comes back. Its own loop syncs every minute, so there is no interval here.
 * - Tells the read source whether another writer holding the indexer lock keeps the account's index, as its status
 *   says.
 * - Hands the index the auth state it runs under on every change of the auth store: the session its files are read
 *   with, and whether a restore runs, which holds the account's run.
 * - Sign-out deletes the index database (`AuthController`); a stop keeps it for the next session.
 * - In a build without the local index, it only deletes the database an earlier `local` deploy left for the visitor
 *   and for each account that signs in, best effort and without waiting.
 */
export class IndexerCoordinator {
  private static instance: IndexerCoordinator | null = null;

  private unsubscribe: (() => void) | null = null;
  /** The index this coordinator runs: an account's, a visitor's (`null`), or none (`undefined`). */
  private owner: Pubky | null | undefined = undefined;

  static getInstance(): IndexerCoordinator {
    return (this.instance ??= new IndexerCoordinator());
  }

  static resetInstance(): void {
    this.instance?.stop();
    this.instance = null;
  }

  start(): void {
    if (this.unsubscribe) return;
    if (!buildHasLocalIndex()) {
      this.unsubscribe = useAuthStore.subscribe(this.discardLeftover);
      this.discardLeftover();
      return;
    }
    const stopAuth = useAuthStore.subscribe(this.follow);
    const stopReadSource = ReadSourceController.subscribeReadSource(this.follow);
    const stopStatus = IndexerController.subscribeLocalIndexStatus(this.tellKeeper);
    this.unsubscribe = () => {
      stopAuth();
      stopReadSource();
      stopStatus();
    };
    document.addEventListener('visibilitychange', this.applyVisibility);
    this.follow();
  }

  stop(): void {
    if (!this.unsubscribe) return;
    this.unsubscribe();
    this.unsubscribe = null;
    document.removeEventListener('visibilitychange', this.applyVisibility);
    this.owner = undefined;
    IndexerController.stopLocalIndex();
  }

  /** The account whose index runs: none once its session needs a new sign-in (ADR-0026). */
  private signedInOwner(): Pubky | null {
    const state = useAuthStore.getState();
    return state.restoreStatus === 'reauth-required' ? null : selectAccountUserPubky(state);
  }

  private isBehindGate(): boolean {
    return useAuthStore.getState().restoreStatus === 'social-migration';
  }

  private discardLeftover = () => {
    const owner = this.isBehindGate() ? null : this.signedInOwner();
    if (owner === this.owner) return;
    this.owner = owner;
    IndexerController.discardLocalIndex(owner);
  };

  /** What the index needs of the auth store, so no layer below the coordinator reads it. */
  private handDownAuth(): void {
    const { session, currentUserPubky, restoreStatus } = useAuthStore.getState();
    IndexerController.setLocalIndexAuth({
      session,
      account: currentUserPubky,
      restoring: restoreStatus === 'idle' || restoreStatus === 'restoring',
    });
  }

  private follow = () => {
    this.handDownAuth();
    const account = this.signedInOwner();
    ReadSourceController.setReadSourceOwner(account);
    const reads = !this.isBehindGate() && ReadSourceController.getReadSources().includes('local');
    const owner = reads ? account : undefined;
    if (owner === this.owner) return;
    this.owner = owner;
    if (owner === undefined) {
      IndexerController.stopLocalIndex();
      return;
    }
    IndexerController.startLocalIndex(owner);
    this.applyVisibility();
  };

  /**
   * Whether another writer keeps the account's index changes what reading it costs, which the read source says. Only
   * the account's own index tells: the last status of the one before stays current a moment after a switch.
   */
  private tellKeeper = () => {
    const status = IndexerController.getLocalIndexStatus();
    if (status === null || typeof this.owner !== 'string' || status.seed !== this.owner) return;
    ReadSourceController.setLocalIndexKeptElsewhere(this.owner, status.indexedElsewhere);
  };

  private applyVisibility = () => {
    if (this.owner === undefined || !getStreamRespectPageVisibility()) return;
    if (document.visibilityState === 'hidden') IndexerController.pauseLocalIndex();
    else IndexerController.resumeLocalIndex();
  };
}
