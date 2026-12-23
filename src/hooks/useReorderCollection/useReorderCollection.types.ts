export interface ReorderDraftEntry {
  /** Envelope item URI (a post's `pubky://…`, a web link) — the stable sortable id. */
  uri: string;
  /** Composite `author:postId` for rendering, or `null` for an item that is no post (`isResourceItemUri`). */
  postId: string | null;
}

export interface UseReorderCollectionOptions {
  /** Composite collection id (`author:postId`). */
  compositeCollectionId: string;
  /** Live envelope `items` (ordered post URIs) from the page's `postDetails`. */
  envelopeItems: string[] | undefined;
}

export interface UseReorderCollectionResult {
  isReorderMode: boolean;
  isSaving: boolean;
  /** Draft order, one entry per envelope item (snapshot taken on enter). */
  draftEntries: ReorderDraftEntry[];
  enterReorder: () => void;
  /** Move the dragged item (`activeUri`) to the drop target's (`overUri`) index. */
  moveItem: (activeUri: string, overUri: string) => void;
  saveOrder: () => Promise<void>;
  cancelReorder: () => void;
}
