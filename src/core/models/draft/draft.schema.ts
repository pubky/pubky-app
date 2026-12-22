/** A composer file as stored: the bytes, not the `File`, so every browser's IndexedDB can hold it. */
export interface DraftFileSchema {
  name: string;
  type: string;
  last_modified: number;
  bytes: ArrayBuffer;
}

/** An article body image, under the staged URI the body references. */
export interface DraftInlineMediaSchema {
  uri: string;
  file: DraftFileSchema;
}

/** The link picked to be embedded instead of the text's first one, and the link whose embed was removed. */
export interface DraftEmbedSchema {
  picked: string | null;
  removed: string | null;
}

export interface DraftModelSchema {
  /** `DRAFT_AUTOSAVE_ID` for the autosave row, a generated id for a saved draft. */
  id: string;
  content: string;
  article_title: string;
  is_article: boolean;
  tags: string[];
  /** A post's attachments, or an article's cover. */
  attachments: DraftFileSchema[];
  inline_media: DraftInlineMediaSchema[];
  /** The author's choice of embed, which stays on this device like the tags; absent in rows written before it was kept. */
  embed?: DraftEmbedSchema | null;
  updated_at: number;
  /** The last known private version, including a pending first PUT so it can be found after a lost reply. */
  remote_head: string | null;
  /** Every private file the versions this device wrote referenced: the candidates a delete collects. */
  remote_media: string[];
  /** Saved here since its last version was written: a fetch neither replaces nor deletes it. */
  unsent: boolean;
}

/** Which revision the user agreed to delete. Do not retain attachment bytes while the prompt is open. */
export type DraftTrimCandidate = Pick<DraftModelSchema, 'id' | 'updated_at' | 'remote_head'>;

/** What a composer save writes: the homeserver fields stay as the stored row has them. */
export type DraftLocalSchema = Omit<DraftModelSchema, 'remote_head' | 'remote_media' | 'unsent'>;

/** The one row autosave overwrites; it never counts toward `DRAFTS_MAX_SAVED`. */
export const DRAFT_AUTOSAVE_ID = 'autosave';

// - &id: primary key
// - updated_at: newest-first listing and dropping the oldest saved draft
export const draftTableSchema = '&id, updated_at';
