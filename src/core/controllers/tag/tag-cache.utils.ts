import { ReadSourceApplication } from '@/application/read-source/read-source';
import { hasCapabilities } from '@/libs/auth/capabilities';
import { useAuthStore } from '@/stores/auth/auth.store';

/**
 * Whether a read's answer still belongs to whoever asked: the same account in the same sign-in, from the same read
 * sources. A read answers for a viewer, not for credentials, so a restore of that sign-in, which replaces the session
 * object, keeps it; a logout or any new sign-in, even as the same account, drops it. A switch of the read sources drops
 * it too: the switch emptied what the sources before answered, and an answer of theirs landing after would refill it.
 */
export function captureViewer(): () => boolean {
  const { currentUserPubky, generation } = useAuthStore.getState();
  const sources = ReadSourceApplication.generation();
  return () => {
    const current = useAuthStore.getState();
    return (
      current.currentUserPubky === currentUserPubky &&
      current.generation === generation &&
      ReadSourceApplication.generation() === sources
    );
  };
}

/** Prevent a write, or a read feeding one, from landing after logout, account replacement or a session swap. */
export function captureViewerSession(): () => boolean {
  const { currentUserPubky, session } = useAuthStore.getState();
  return () => {
    const current = useAuthStore.getState();
    return current.currentUserPubky === currentUserPubky && current.session === session;
  };
}

/** Whether the current session may write a viewer-owned `pubky://<viewer>/pub/...` file; root sessions cover every app. */
export function captureSessionWriteAccess(): (uri: string) => boolean {
  const { session } = useAuthStore.getState();
  return (uri) => {
    const path = uri.replace(/^pubky:\/\/[^/]+/, '');
    return session !== null && hasCapabilities(session.info.capabilities, [`${path}:w`]);
  };
}
