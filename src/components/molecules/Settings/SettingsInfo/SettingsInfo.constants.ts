import { LEGAL_ENTITY_NAME } from '@/config/legal';

export const FAQ_QUESTIONS = [
  'howCanIUpdateMyProfileInformation',
  'howCanIDeleteMyPost',
  'howDoIMuteSomeone',
  'howCanIRestoreMyAccount',
  'howIsPubkyDifferentFromOtherSocialPlatforms',
] as const;

export const COPYRIGHT_TEXT = `© ${new Date().getFullYear()} ${LEGAL_ENTITY_NAME}`;
