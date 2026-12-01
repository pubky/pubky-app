'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import { ONBOARDING_ROUTES, PROFILE_ROUTES, SETTINGS_ROUTES } from '@/app/routes';
import { USER_BIO_MAX_LENGTH, USER_NAME_MAX_LENGTH, USER_NAME_MIN_LENGTH } from '@/config/user';
import { AuthController } from '@/controllers/auth/auth';
import { FileController } from '@/controllers/file/file';
import { ProfileController } from '@/controllers/profile/profile';
import type { TCommitUpdateDetailsParams } from '@/controllers/profile/profile.types';
import { SocialMigrationController } from '@/controllers/social-migration/social-migration';
import { useRequireAuth } from '@/hooks/useRequireAuth/useRequireAuth';
import { useValidationMessage } from '@/i18n/useValidationMessage';
import { AppError } from '@/libs/error/error';
import { isAuthError, isValidationError, requiresLogin } from '@/libs/error/error.utils';
import { getImageUploadSizeLimitToastMessage } from '@/libs/image/imageUploadSizeLimit';
import { Logger } from '@/libs/logger/logger';
import { normalizeProfileLinkUrl } from '@/libs/profile/profileLinks';
import { generateRandomUsername, isReservedUserName } from '@/libs/utils/utils';
import { toast } from '@/molecules/Toaster/toast';
import type { TFileAttachmentResult } from '@/pipes/file/file.types';
import { profileLinkUrlSchema, type UiUserSchema, UserValidator } from '@/pipes/user/user.validator';
import type { NexusUserDetails } from '@/services/nexus/nexus.types';
import { useLocalFilesStore } from '@/stores/localFiles/localFiles.store';
import {
  type ProfileLink,
  type ProfileSubmitPhase,
  type UseProfileFormProps,
  type UseProfileFormReturn,
} from './useProfileForm.types';

const DEFAULT_LINKS: ProfileLink[] = [
  { label: 'WEBSITE', url: '' },
  { label: 'X (TWITTER)', url: '' },
];

const nameSchema = z
  .string()
  .trim()
  .min(USER_NAME_MIN_LENGTH, `Name must be at least ${USER_NAME_MIN_LENGTH} characters`)
  .max(USER_NAME_MAX_LENGTH, `Name must be no more than ${USER_NAME_MAX_LENGTH} characters`)
  // `[DELETED]` is the label the app shows for a tombstoned user, so a live profile cannot take it.
  // Mirrors `UserValidator` (the submit gate); both read the rule from `isReservedUserName`.
  .refine((value) => !isReservedUserName(value), { message: 'This name is reserved' });
const bioSchema = z
  .string()
  .trim()
  .max(USER_BIO_MAX_LENGTH, `Bio must be no more than ${USER_BIO_MAX_LENGTH} characters`);

function getProfileFormLinks(userDetails: NexusUserDetails): ProfileLink[] {
  const formattedLinks = (userDetails.links ?? []).map((link) => ({
    label: link.title.toUpperCase(),
    url: link.url,
  }));
  return formattedLinks.length > 0 ? formattedLinks : DEFAULT_LINKS;
}

/** The index of the link a v1 profile refusal names (`links[n].url`), or null for any other member. */
function getRefusedLinkIndex(error: AppError): number | null {
  const field = error.context?.field;
  const match = typeof field === 'string' ? /^links\[(\d+)\]\.url$/.exec(field) : null;
  return match ? Number(match[1]) : null;
}

function areProfileLinksEqual(left: ProfileLink[], right: ProfileLink[]): boolean {
  return (
    left.length === right.length &&
    left.every((link, index) => link.label === right[index]?.label && link.url === right[index]?.url)
  );
}

/**
 * The fields the user changed against the profile the form was filled from. An edit sends only
 * these, so a field the user never touched can't republish a stale cached value.
 */
function getProfileChanges(
  user: z.infer<typeof UiUserSchema>,
  links: ProfileLink[],
  userDetails: NexusUserDetails | null | undefined,
): TCommitUpdateDetailsParams['changes'] {
  const changes: TCommitUpdateDetailsParams['changes'] = {};
  if (user.name !== (userDetails?.name || '').trim()) changes.name = user.name;
  if ((user.bio ?? '') !== (userDetails?.bio || '').trim()) changes.bio = user.bio ?? '';
  // Compare what would be published, excluding UI-only placeholders and URL whitespace.
  // Keep invalid stored URLs as-is (including bare X handles) so correcting or removing
  // one is still an edit; only new form input gets the X-handle rewrite.
  const originalLinks = (userDetails?.links ?? []).map((link) => ({
    label: link.title.toUpperCase(),
    url: link.url.trim(),
  }));
  const rowsChanged = !areProfileLinksEqual(links, userDetails ? getProfileFormLinks(userDetails) : DEFAULT_LINKS);
  if (rowsChanged && !areProfileLinksEqual(user.links ?? [], originalLinks)) {
    changes.links = user.links ?? [];
  }
  return changes;
}

export function useProfileForm(props: UseProfileFormProps): UseProfileFormReturn {
  const imageMessage = useTranslations('ImageUpload');
  const ui = useTranslations('useProfileForm');
  const fieldMessage = useValidationMessage();
  const submitLabel = useTranslations('ProfileSubmit');
  const { mode, pubky } = props;
  // Extract userDetails for edit mode to avoid object reference issues in useEffect
  const userDetails = props.mode === 'edit' ? props.userDetails : undefined;
  const editRedirectTo = props.mode === 'edit' ? props.redirectTo : undefined;
  const setShowWelcomeDialog = props.mode === 'create' ? props.setShowWelcomeDialog : undefined;
  const idleSubmitText = mode === 'create' || editRedirectTo ? 'continue' : 'saveProfile';

  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Generate a stable initial username for create mode (only generated once)
  const initialUsername = useMemo(() => (mode === 'create' ? generateRandomUsername() : ''), [mode]);

  // Form state
  const [name, setName] = useState(initialUsername);
  const [bio, setBio] = useState('');
  const [links, setLinks] = useState<ProfileLink[]>(DEFAULT_LINKS);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const inFlight = useRef(false);
  const { waitForAuth } = useRequireAuth();
  // The post-save redirect fetches its route on click (nothing prefetches it), so it runs as a
  // transition: the submit button keeps its loading state until the next screen renders instead
  // of dropping it the moment the save completes.
  const [isNavigating, startNavigation] = useTransition();
  const [isLoading, setIsLoading] = useState(mode === 'edit');
  const [submitText, setSubmitText] = useState<ProfileSubmitPhase>(idleSubmitText);

  // Edit mode specific state
  const [avatarChanged, setAvatarChanged] = useState(false);
  const [migrationNoticeAcknowledged, setMigrationNoticeAcknowledged] = useState(false);

  // Crop dialog state
  const [cropDialogOpen, setCropDialogOpen] = useState(false);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [pendingAvatarPreview, setPendingAvatarPreview] = useState<string | null>(null);

  // Error state
  const [nameError, setNameError] = useState<string | null>(null);
  const [bioError, setBioError] = useState<string | null>(null);
  const [linkUrlErrors, setLinkUrlErrors] = useState<Record<number, string | null>>({});
  const [avatarError, setAvatarError] = useState<string | null>(null);

  // Load existing profile data (edit mode only)
  useEffect(() => {
    if (mode === 'edit' && userDetails) {
      setName(userDetails.name || '');
      setBio(userDetails.bio || '');

      // Convert links from NexusUserLink format to form format
      setLinks(getProfileFormLinks(userDetails));

      // Set avatar if exists
      // Note: We intentionally don't use the local store's blob URL here because:
      // 1. Blob URLs are ephemeral and can be revoked/invalidated
      // 2. The cleanup effect may revoke avatarPreview when unmounting
      // 3. The local store is for immediate display, not form state restoration
      if (userDetails.image && pubky) {
        let avatarUrl = FileController.getAvatarUrl(pubky, userDetails.indexed_at);
        // TODO: Has to be fixed with the ServiceWorker
        // Assign a random number (0-100000) as a query parameter to avatarUrl for cache busting
        avatarUrl = `${avatarUrl}${Math.floor(Math.random() * 100000)}`;
        setAvatarPreview(avatarUrl);
      }

      setIsLoading(false);
    }
  }, [mode, userDetails, pubky]);

  // The account update's one-shot note on values it could not carry over (D17), on the settings
  // page only (not the onboarding revisit). Read from this browser's record once the form has
  // loaded, so the server render never reads storage.
  const hasMigrationNotice = mode === 'edit' && !editRedirectTo;
  const migrationNotice =
    hasMigrationNotice && pubky && !isLoading && !migrationNoticeAcknowledged
      ? SocialMigrationController.getPendingProfileNotice(pubky)
      : null;

  const handleDismissMigrationNotice = () => {
    if (pubky) SocialMigrationController.acknowledgeProfileNotice(pubky);
    setMigrationNoticeAcknowledged(true);
  };

  const isEditProfileDirty =
    mode === 'edit' &&
    userDetails !== undefined &&
    userDetails !== null &&
    (name !== (userDetails.name || '') ||
      bio !== (userDetails.bio || '') ||
      !areProfileLinksEqual(links, getProfileFormLinks(userDetails)) ||
      avatarChanged);

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      if (avatarPreview && avatarPreview.startsWith('blob:')) {
        URL.revokeObjectURL(avatarPreview);
      }
      if (pendingAvatarPreview) URL.revokeObjectURL(pendingAvatarPreview);
    };
  }, [avatarPreview, pendingAvatarPreview]);

  // Validation helpers
  const validateName = useCallback((value: string) => {
    const res = nameSchema.safeParse(value);
    setNameError(res.success ? null : (res.error.issues[0]?.message ?? 'Invalid name'));
  }, []);

  const validateBio = useCallback((value: string) => {
    if (value.trim().length === 0) {
      setBioError(null);
    } else {
      const res = bioSchema.safeParse(value);
      setBioError(res.success ? null : (res.error.issues[0]?.message ?? 'Invalid bio'));
    }
  }, []);

  const validateLinkUrl = useCallback(
    (value: string, index: number) => {
      if (value.trim().length === 0) {
        setLinkUrlErrors((prev) => ({ ...prev, [index]: null }));
      } else {
        // Validate what we would store: a bare X handle is rewritten to its profile URL first.
        const res = profileLinkUrlSchema.safeParse(normalizeProfileLinkUrl(links[index]?.label ?? '', value));
        setLinkUrlErrors((prev) => ({
          ...prev,
          [index]: res.success ? null : (res.error.issues[0]?.message ?? 'Invalid URL'),
        }));
      }
    },
    [links],
  );

  const validateUser = useCallback(() => {
    const avatarToValidate = mode === 'edit' && !avatarChanged ? null : avatarFile;
    // Validate and save the normalized links, so accepting a bare X handle is one behaviour.
    const normalizedLinks = links.map((link) => ({ ...link, url: normalizeProfileLinkUrl(link.label, link.url) }));
    const { data, error } = UserValidator.check(name, bio, normalizedLinks, avatarToValidate);

    if (error.length > 0) {
      for (const issue of error) {
        switch (issue.type) {
          case 'name':
            setNameError(issue.message);
            break;
          case 'bio':
            setBioError(issue.message);
            break;
          case 'avatar':
            setAvatarError(issue.message);
            break;
          default:
            if (issue.type.startsWith('link_')) {
              const linkIndex = parseInt(issue.type.split('_')[1], 10);
              if (!isNaN(linkIndex)) {
                setLinkUrlErrors((prev) => ({ ...prev, [linkIndex]: issue.message }));
              }
            }
            break;
        }
      }
      return;
    }

    return data;
  }, [mode, avatarChanged, avatarFile, name, bio, links]);

  // File handlers
  const handleChooseFileClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0] ?? null;
      if (!file) return;

      if (!file.type.startsWith('image/')) {
        setAvatarError('Avatar must be an image file');
        return;
      }

      if (pendingAvatarPreview) URL.revokeObjectURL(pendingAvatarPreview);

      const nextPreview = URL.createObjectURL(file);
      setPendingAvatarFile(file);
      setPendingAvatarPreview(nextPreview);
      setCropDialogOpen(true);
      setAvatarError(null);
    },
    [pendingAvatarPreview],
  );

  const resetPendingAvatar = useCallback(() => {
    if (pendingAvatarPreview) {
      URL.revokeObjectURL(pendingAvatarPreview);
    }
    setPendingAvatarFile(null);
    setPendingAvatarPreview(null);
  }, [pendingAvatarPreview]);

  const handleDeleteLink = useCallback((index: number) => {
    setLinks((prev) => prev.filter((_, i) => i !== index));
    setLinkUrlErrors({});
  }, []);

  const handleDeleteAvatar = useCallback(() => {
    if (avatarPreview && avatarPreview.startsWith('blob:')) {
      URL.revokeObjectURL(avatarPreview);
    }
    setAvatarFile(null);
    setAvatarPreview(null);
    if (mode === 'edit') {
      setAvatarChanged(true);
    }
    setAvatarError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [avatarPreview, mode]);

  const handleCropCancel = useCallback(() => {
    resetPendingAvatar();
    setCropDialogOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [resetPendingAvatar]);

  const handleCropBack = useCallback(() => {
    resetPendingAvatar();
    setCropDialogOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }, [resetPendingAvatar]);

  const handleCropComplete = useCallback(
    (file: File, previewUrl: string) => {
      resetPendingAvatar();
      if (avatarPreview && avatarPreview.startsWith('blob:')) {
        URL.revokeObjectURL(avatarPreview);
      }
      setAvatarFile(file);
      setAvatarPreview(previewUrl);
      if (mode === 'edit') {
        setAvatarChanged(true);
      }
      setCropDialogOpen(false);
      setAvatarError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    },
    [resetPendingAvatar, avatarPreview, mode],
  );

  // Submit handler
  const handleSubmit = useCallback(async () => {
    if (!pubky) return;

    if (mode === 'edit' && editRedirectTo && !isEditProfileDirty) {
      router.push(editRedirectTo);
      return;
    }

    if (inFlight.current) return;
    inFlight.current = true;
    setIsSaving(true);
    setSubmitText('saving');

    try {
      if (!(await waitForAuth())) {
        setSubmitText(idleSubmitText);
        return;
      }
      const user = validateUser();
      if (!user) {
        setSubmitText(idleSubmitText);
        return;
      }

      // Handle avatar upload
      let avatarAttachment: TFileAttachmentResult | null = null;
      // Edit mode sends only what changed; everything else keeps its published value
      const changes: TCommitUpdateDetailsParams['changes'] =
        mode === 'edit' ? getProfileChanges(user, links, userDetails) : {};

      if (mode === 'create') {
        // Nexus ignores a new user's file uploads until their first profile is indexed, and for good:
        // the bytes go after the profile. Hashing names the URI the first profile already carries.
        if (avatarFile) {
          avatarAttachment = await FileController.toFileAttachment({ file: avatarFile, pubky });
        }
      } else if (avatarChanged) {
        if (avatarFile) {
          setSubmitText('uploadingAvatar');
          const uploadedImage = await FileController.commitCreate({ file: avatarFile, pubky });
          if (!uploadedImage) {
            setSubmitText('tryAgain');
            return;
          }
          changes.image = uploadedImage;
        } else {
          changes.image = null;
        }
      }

      setSubmitText('savingProfile');

      if (mode === 'create') {
        await ProfileController.commitCreate({ profile: user, image: avatarAttachment?.media.url ?? null, pubky });
        if (avatarAttachment) {
          setSubmitText('uploadingAvatar');
          await FileController.commitCreateAttachment({ fileAttachment: avatarAttachment });
        }
        // Store a NEW blob URL globally so all avatar components show the new avatar instantly
        // We create a separate blob URL so the form's cleanup can safely revoke its own
        if (avatarFile) {
          const globalBlobUrl = URL.createObjectURL(avatarFile);
          useLocalFilesStore.getState().setProfile(globalBlobUrl);
        }
        await AuthController.bootstrapWithDelay();
        setShowWelcomeDialog?.(true);
        startNavigation(() => {
          router.push(ONBOARDING_ROUTES.TAGS);
        });
      } else {
        await ProfileController.commitUpdate({ pubky, changes });
        // A saved profile is the user's answer to the account update's note
        if (hasMigrationNotice) {
          SocialMigrationController.acknowledgeProfileNotice(pubky);
          setMigrationNoticeAcknowledged(true);
        }
        // Update local avatar store: set NEW blob URL if new avatar, clear if deleted
        // We create a separate blob URL so the form's cleanup can safely revoke its own
        if (avatarChanged) {
          if (avatarFile) {
            const globalBlobUrl = URL.createObjectURL(avatarFile);
            useLocalFilesStore.getState().setProfile(globalBlobUrl);
          } else {
            // Avatar was deleted
            useLocalFilesStore.getState().setProfile(null);
          }
        }
        toast({
          title: ui('profileUpdated'),
        });
        startNavigation(() => {
          router.push(editRedirectTo ?? PROFILE_ROUTES.PROFILE);
        });
      }
    } catch (error) {
      const sizeLimitMessage = getImageUploadSizeLimitToastMessage(error, imageMessage);
      if (sizeLimitMessage) {
        setSubmitText('tryAgain');
        toast({
          variant: 'error',
          description: sizeLimitMessage,
        });
        return;
      }

      if (error instanceof AppError) {
        // Handle session expiration - user needs to re-authenticate
        if (requiresLogin(error)) {
          Logger.error('Session expired while saving profile', error);
          setSubmitText('tryAgain');
          toast({
            variant: 'error',
            description: ui('sessionExpiredPleaseSignIn'),
          });
          return;
        }

        // Handle auth errors from homeserver
        if (isAuthError(error)) {
          Logger.error('Failed to save profile in Homeserver', error);
          setSubmitText('tryAgain');
          toast({
            variant: 'error',
            description: ui('couldNotSaveProfile'),
          });
          return;
        }

        // The data model refused a link the form let through (`UserNormalizer.to` and
        // `ProfileApplication` name the member in `context.field`): show it on that link, as the
        // submit gate does, instead of a toast that cannot say which field to fix. The model saw
        // the rows with a URL only, so its index counts those. A refusal that names no loaded row
        // (the stored list is longer than the form's) falls through to the toast: an error on a
        // row the form does not show would block the submit with nothing to fix.
        const refusedLink = isValidationError(error) ? getRefusedLinkIndex(error) : null;
        const row =
          refusedLink === null
            ? undefined
            : links.flatMap((link, index) => (link.url.trim().length > 0 ? [index] : []))[refusedLink];
        if (row !== undefined) {
          setLinkUrlErrors((prev) => ({ ...prev, [row]: 'Invalid URL' }));
          setSubmitText(idleSubmitText);
          return;
        }
      }

      setSubmitText('tryAgain');
      toast({
        variant: 'error',
        description: mode === 'create' ? ui('couldNotRefreshProfile') : ui('couldNotUpdateProfile'),
      });
    } finally {
      inFlight.current = false;
      setIsSaving(false);
    }
  }, [
    waitForAuth,
    pubky,
    mode,
    validateUser,
    imageMessage,
    links,
    avatarFile,
    avatarChanged,
    userDetails,
    editRedirectTo,
    idleSubmitText,
    isEditProfileDirty,
    hasMigrationNotice,
    setShowWelcomeDialog,
    router,
    ui,
  ]);

  const handleCancel = useCallback(() => {
    // Check if there's navigation history to go back to
    // history.length > 1 indicates the user has navigation history
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      // Fallback to settings account page if no history (direct URL access)
      router.push(SETTINGS_ROUTES.ACCOUNT);
    }
  }, [router]);

  // Computed values
  const isSubmitDisabled =
    !!nameError ||
    name.trim().length < USER_NAME_MIN_LENGTH ||
    !!bioError ||
    Object.values(linkUrlErrors).some((m) => !!m) ||
    !!avatarError ||
    isSaving ||
    isNavigating;

  return {
    state: {
      name,
      bio,
      links,
      avatarFile,
      avatarPreview,
      isSaving: isSaving || isNavigating,
      isLoading,
      submitText: submitLabel(submitText),
      migrationNotice,
    },
    errors: {
      nameError: fieldMessage(nameError),
      bioError: fieldMessage(bioError),
      linkUrlErrors: Object.fromEntries(
        Object.entries(linkUrlErrors).map(([index, error]) => [index, fieldMessage(error)]),
      ),
      avatarError: fieldMessage(avatarError),
    },
    handlers: {
      setName: (value: string) => {
        setName(value);
        validateName(value);
      },
      setBio: (value: string) => {
        setBio(value);
        validateBio(value);
      },
      setLinks,
      handleChooseFileClick,
      handleFileChange,
      handleDeleteLink,
      handleDeleteAvatar,
      handleCropCancel,
      handleCropBack,
      handleCropComplete,
      handleSubmit,
      handleCancel,
      handleDismissMigrationNotice,
      validateLinkUrl,
      validateName,
    },
    cropDialog: {
      cropDialogOpen,
      pendingAvatarFile,
      pendingAvatarPreview,
    },
    fileInputRef,
    isSubmitDisabled,
  };
}
