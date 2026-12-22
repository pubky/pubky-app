/** An article body image a draft carries, under the staged URI its body references. */
export interface DraftInlineMedia {
  uri: string;
  file: File;
}

/** The author's choice of which link of the text a post embeds, each link as the text writes it. */
export interface DraftEmbed {
  /** The link picked instead of the first one. */
  picked: string | null;
  /** The link whose embed was removed. */
  removed: string | null;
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
  /** Left out or null without a choice, as in a draft saved before drafts kept one: the first link is embedded. */
  embed?: DraftEmbed | null;
}

export interface Draft extends DraftContent {
  id: string;
  isAutosave: boolean;
  updatedAt: number;
}

/** The composer a draft is loaded into; `post` is the new post composer, which writes articles too. */
export type DraftTarget = 'post' | 'reply' | 'repost';
