'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/atoms/DropdownMenu/DropdownMenu';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/atoms/Sheet/Sheet';
import { MENU_VARIANT } from '@/config/ui';
import { useDeletePost } from '@/hooks/useDeletePost/useDeletePost';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import { useOpenedOnce } from '@/hooks/useOpenedOnce/useOpenedOnce';
import { usePostDetails } from '@/hooks/usePostDetails/usePostDetails';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { DialogConfirmDelete } from '@/molecules/DialogConfirmDelete/DialogConfirmDelete';
import { DialogEditCollection } from '@/organisms/Collections/DialogEditCollection/DialogEditCollection';
import { DialogLocksAuth } from '@/organisms/DialogLocksAuth/DialogLocksAuth';
import { DialogEditPost } from '../DialogEditPost/DialogEditPost';
import { DialogReportPost } from '../DialogReportPost/DialogReportPost';
import type { PostMenuActionsProps } from './PostMenuActions.types';
import { PostMenuActionsContent } from './PostMenuActionsContent/PostMenuActionsContent';

export function PostMenuActions({ postId, trigger }: PostMenuActionsProps) {
  const ui = useTranslations('PostMenuActions');
  const deleteText = useTranslations('useDeletePost');
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [locksSignInOpen, setLocksSignInOpen] = useState(false);
  const reportDialogMounted = useOpenedOnce(reportDialogOpen);
  const editDialogMounted = useOpenedOnce(editDialogOpen);
  const deleteConfirmMounted = useOpenedOnce(deleteConfirmOpen);
  const locksSignInMounted = useOpenedOnce(locksSignInOpen);
  const { deletePost, isDeleting, needsLocksSignIn, clearLocksSignIn } = useDeletePost({
    active: deleteConfirmOpen || locksSignInOpen,
  });
  const { requireAuth } = useRequireAuth();
  const { postDetails } = usePostDetails(postId);
  // Collection posts use a dedicated form dialog because their content is a
  // structured envelope (name/description/cover), unlike the free-form text /
  // article content handled by DialogEditPost.
  const isCollection = postDetails?.kind === 'collection';
  const closeMenu = () => setOpen(false);

  const handleReportClick = () => {
    closeMenu();
    setReportDialogOpen(true);
  };

  const handleEditClick = () => {
    setEditDialogOpen(true);
  };

  const handleDeleteClick = () => {
    closeMenu();
    setDeleteConfirmOpen(true);
  };

  // A closed confirm dialog forgets the sign-in offer: the creator may sign in elsewhere before reopening it.
  const handleDeleteConfirmOpenChange = (nextOpen: boolean) => {
    setDeleteConfirmOpen(nextOpen);
    if (!nextOpen) clearLocksSignIn();
  };

  const handleDeleteConfirm = () => {
    return deletePost(postId);
  };

  // The Lock Server refused the lock deletion: sign in to it alone, then retry the delete.
  const handleLocksSignInSuccess = async () => {
    if (await deletePost(postId)) handleDeleteConfirmOpenChange(false);
  };

  // Handle open/close with auth check - opens sign-in dialog for unauthenticated users
  const handleOpenChange = (newOpen: boolean) => {
    if (newOpen) {
      requireAuth(() => setOpen(true));
    } else {
      setOpen(false);
    }
  };

  return (
    <>
      {isMobile ? (
        <Sheet open={open} onOpenChange={handleOpenChange}>
          <SheetTrigger asChild>{trigger}</SheetTrigger>
          <SheetContent side="bottom" onOpenAutoFocus={(e) => e.preventDefault()}>
            <SheetHeader>
              <SheetTitle className="sr-only">{ui('postActions')}</SheetTitle>
            </SheetHeader>
            <Container overrideDefaults className="flex flex-col gap-2">
              <PostMenuActionsContent
                active={open}
                postId={postId}
                variant={MENU_VARIANT.SHEET}
                onActionComplete={closeMenu}
                onReportClick={handleReportClick}
                onEditClick={handleEditClick}
                onDeleteClick={handleDeleteClick}
                isDeleting={isDeleting}
              />
            </Container>
          </SheetContent>
        </Sheet>
      ) : (
        <DropdownMenu open={open} onOpenChange={handleOpenChange}>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="flex w-56 flex-col gap-2.5"
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            <PostMenuActionsContent
              active={open}
              postId={postId}
              variant={MENU_VARIANT.DROPDOWN}
              onActionComplete={closeMenu}
              onReportClick={handleReportClick}
              onEditClick={handleEditClick}
              onDeleteClick={handleDeleteClick}
              isDeleting={isDeleting}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {reportDialogMounted && (
        <DialogReportPost open={reportDialogOpen} onOpenChange={setReportDialogOpen} postId={postId} />
      )}
      {editDialogMounted &&
        (isCollection ? (
          <DialogEditCollection open={editDialogOpen} onOpenChange={setEditDialogOpen} compositeCollectionId={postId} />
        ) : (
          <DialogEditPost open={editDialogOpen} onOpenChangeAction={setEditDialogOpen} postId={postId} />
        ))}
      {deleteConfirmMounted && (
        <DialogConfirmDelete
          open={deleteConfirmOpen}
          onOpenChange={handleDeleteConfirmOpenChange}
          onConfirm={handleDeleteConfirm}
          description={postDetails?.lock ? ui('thisActionCannotBeUndoneThePostAnd') : undefined}
          signInNotice={needsLocksSignIn ? deleteText('locksSignIn') : undefined}
          onSignIn={needsLocksSignIn ? () => setLocksSignInOpen(true) : undefined}
        />
      )}
      {locksSignInMounted && (
        <DialogLocksAuth
          mode="signin"
          open={locksSignInOpen}
          onOpenChange={setLocksSignInOpen}
          onSuccess={() => void handleLocksSignInSuccess()}
        />
      )}
    </>
  );
}
