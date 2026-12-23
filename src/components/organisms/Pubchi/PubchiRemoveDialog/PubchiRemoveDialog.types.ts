export interface PubchiRemoveDialogProps {
  open: boolean;
  loading: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves to whether the question is settled and the dialog can close. */
  onConfirm: () => Promise<boolean>;
}
