export interface DialogSaveDraftProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The dialog stays open, its buttons disabled, until a returned promise settles. */
  onSave: () => void | Promise<void>;
  onDiscard: () => void | Promise<void>;
}
