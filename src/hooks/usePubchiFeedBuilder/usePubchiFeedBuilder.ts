import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { APP_ROUTES, SETTINGS_ROUTES } from '@/app/routes';
import { SOCIAL_V1_FEEDS_DIRECTORY } from '@/config/auth';
import { isProfileTagReachSupported, TAGGED_AS_FILTER_KEY } from '@/config/feed';
import type { TFeedCreateParams } from '@/controllers/feed/feed.types';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { StreamPostsController } from '@/controllers/stream/posts/posts';
import {
  CUSTOM_FEED_CONTENT_ALL,
  type CustomFeedFormData,
  customFeedFormDefaults,
  customFeedFormValuesFromFeed,
} from '@/hooks/useCustomFeedForm/useCustomFeedForm.types';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { sessionCovers } from '@/libs/pubchi/capabilities';
import { pubchiErrorCopy, pubchiQueryErrorCode } from '@/libs/pubchi/error-copy';
import { feedProposalV2ToCreateParams, type InterpretedFeed } from '@/libs/pubchi/feed-map';
import type { FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import { buildFeedStreamId } from '@/models/feed/feed.helpers';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';

type UsePubchiFeedBuilderParams = {
  /** Missing while the user fills in the feed by hand. */
  proposal?: FeedProposalV2;
  /** The feed being changed. Missing for a new feed. */
  existingFeed?: FeedModelSchema;
  /** What `proposal` is a change of. */
  interpretedFrom?: InterpretedFeed;
  onOpenChange: (open: boolean) => void;
};

/** `count` is null when this browser could not read its saved posts. */
type FeedPreview = { count: number | null };

const PREVIEW_DELAY_MS = 250;

/** Why the feed cannot be saved yet, where the form itself shows nothing. */
type PubchiFeedProblem = 'tagNeeded' | 'profileTagsReach';

/** The two rules of `FeedValidators.validateTagScope` that a proposal can break. */
function findProblem({ tags, domain_tags, reach }: TFeedCreateParams): PubchiFeedProblem | undefined {
  if (tags.length === 0 && domain_tags.length === 0) return 'tagNeeded';
  return domain_tags.length > 0 && !isProfileTagReachSupported(reach) ? 'profileTagsReach' : undefined;
}

function toFeedSettings({ reach, content, ...rest }: CustomFeedFormData): TFeedCreateParams {
  return {
    ...rest,
    reach: reach === TAGGED_AS_FILTER_KEY ? ('wot' as const) : reach,
    content: content === CUSTOM_FEED_CONTENT_ALL ? null : content,
  };
}

export function usePubchiFeedBuilder({
  proposal,
  existingFeed,
  interpretedFrom,
  onOpenChange,
}: UsePubchiFeedBuilderParams) {
  const toastText = useAsyncTranslations('usePubchiFeedBuilder');
  const errorText = useAsyncTranslations('PubchiErrors');
  const pathname = usePathname();
  const router = useRouter();
  const owner = useAuthStore((state) => state.currentUserPubky);
  // The form is created once per builder revision, so these are its starting values and not live ones.
  const [initialValues] = useState<CustomFeedFormData>(() => {
    if (proposal) {
      const params = feedProposalV2ToCreateParams(proposal, interpretedFrom);
      return customFeedFormValuesFromFeed({ ...params, id: '', created_at: 0, updated_at: 0 });
    }
    return existingFeed ? customFeedFormValuesFromFeed(existingFeed) : customFeedFormDefaults;
  });
  const [draft, setDraft] = useState(initialValues);
  const [preview, setPreview] = useState<FeedPreview>({ count: 0 });

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!owner) {
        setPreview({ count: null });
        return;
      }
      void (async () => {
        try {
          const streamId = buildFeedStreamId(
            { ...toFeedSettings(draft), id: existingFeed?.id ?? 'pubchi-preview', created_at: 0, updated_at: 0 },
            owner,
          );
          const cached = await StreamPostsController.getLocalStream({ streamId });
          if (!cancelled) setPreview({ count: cached?.stream.length ?? 0 });
        } catch {
          if (!cancelled) setPreview({ count: null });
        }
      })();
    }, PREVIEW_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [draft, existingFeed?.id, owner]);

  const save = async (data: CustomFeedFormData): Promise<boolean> => {
    if (!owner) return false;
    const capabilities = useAuthStore.getState().selectSession()?.info.capabilities ?? [];
    // An old sign-in can cover Pubchi and still lack the folder where feeds are kept.
    if (!sessionCovers(capabilities, SOCIAL_V1_FEEDS_DIRECTORY)) {
      toast({
        variant: 'error',
        title: toastText('approvalNeeded'),
        action: {
          label: toastText('openSettings'),
          altText: toastText('openSettings'),
          onClick: () => router.push(SETTINGS_ROUTES.PUBCHI),
        },
      });
      return false;
    }

    let applied: Awaited<ReturnType<typeof PubchiController.commitApplyFeed>>;
    try {
      applied = await PubchiController.commitApplyFeed({
        params: toFeedSettings(data),
        ...(existingFeed ? { existingFeedId: existingFeed.id } : {}),
        ...(proposal ? { proposal } : {}),
      });
    } catch (error) {
      const code = pubchiQueryErrorCode(error);
      toast({
        variant: 'error',
        title: code === 'PUBCHI_READ_ONLY' ? errorText(pubchiErrorCopy(code).messageKey) : toastText('feedNotSaved'),
      });
      return false;
    }
    const { feed, provenanceSaved } = applied;
    // The account changed while the write waited: nothing was saved, and nobody is here to tell.
    if (!feed || useAuthStore.getState().currentUserPubky !== owner) return false;

    toast(
      proposal && !provenanceSaved
        ? { variant: 'warning', title: toastText('recordNotSaved') }
        : { title: toastText(existingFeed ? 'feedUpdated' : 'feedCreated') },
    );
    // Changed settings give a feed a new ID, and with it a new address. Move only a reader who is on the old one.
    if (existingFeed && feed.id !== existingFeed.id && pathname === `${APP_ROUTES.FEED}/${existingFeed.id}`) {
      router.replace(`${APP_ROUTES.FEED}/${feed.id}`);
    }
    onOpenChange(false);
    return true;
  };

  const settings = toFeedSettings(draft);
  return { initialValues, preview, problem: findProblem(settings), save, setDraft, settings };
}
