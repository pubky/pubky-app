/** An article body image a draft carries, under the staged URI its body references. */
export interface DraftInlineMedia {
  uri: string;
  file: File;
}

/** What a composer holds, as a draft saves and restores it. */
export interface DraftContent {
  content: string;
  articleTitle: string;
  isArticle: boolean;
  tags: string[];
  /** A post's attachments, or an article's cover. */
  attachments: File[];
  inlineMedia: DraftInlineMedia[];
}

export interface Draft extends DraftContent {
  id: string;
  isAutosave: boolean;
  updatedAt: number;
}

/** The composer a draft is loaded into; `post` is the new post composer, which writes articles too. */
export type DraftTarget = 'post' | 'reply' | 'repost';
