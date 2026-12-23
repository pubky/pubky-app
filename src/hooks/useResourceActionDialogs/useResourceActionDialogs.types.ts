/** A menu of a resource's footer: the save picker, or the ⋯ menu. */
export type TResourceMenu = 'save' | 'more';

/** What `ResourceActions` takes from the owner of its dialogs and its open menu. */
export interface ResourceActionDialogProps {
  /**
   * Opens the Reply dialog on `uri` where its owner renders it, as a post's page owns its dialogs
   * (`usePostReplyRepostDialogs`). Without it the footer opens its own.
   */
  onReply?: (uri: string) => void;
  /** Opens Post about this's composer on `postUri` where its owner renders it, as `onReply`. */
  onPost?: (postUri: string) => void;
  /** The open menu, held by the owner that gives `onOpenMenuChange`; without it the footer holds its own. */
  openMenu?: TResourceMenu | null;
  onOpenMenuChange?: (menu: TResourceMenu | null) => void;
}
