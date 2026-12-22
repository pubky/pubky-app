import type { Pubky } from '@/models/models.types';

export type PubchiDraftPostStatus =
  'proposed' | 'applying' | 'applied' | 'failed' | 'reverted' | 'rejected' | 'reconciliation-pending';

/** A tag written with the published post. The hash tells it from one the user added there later. */
export type PubchiPublishedTag = { label: string; document_sha256: string };

export type PubchiDraftPostRecord = {
  id: string;
  owner: Pubky;
  bot: Pubky;
  served_purpose: 'ask';
  question: string;
  submitted_at: number;
  response_run_id: string;
  response: unknown;
  response_sha256?: string;
  status: PubchiDraftPostStatus;
  post_uri?: string;
  composite_post_id?: string;
  /** Set only after the post write returns its own ID; content similarity is never proof. */
  publication_confirmed?: boolean;
  /** Every tag the publication wrote or was about to write, hashtags from the text included. */
  published_tags?: PubchiPublishedTag[];
  updated_at: number;
};

export const pubchiDraftPostTableSchema = 'id, owner, status, updated_at';
