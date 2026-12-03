import { ApiResponseError } from '@/libs/api/client-request';
import { AuthErrorCode, ClientErrorCode, RateLimitErrorCode } from '@/libs/error/error.codes';
import { isAppError, isValidationError } from '@/libs/error/error.utils';

export function actionErrorMessage(error: unknown, fallback: string, translate: (key: string) => string) {
  if (error instanceof ApiResponseError) {
    if (error.status === 400 || error.status === 422) return translate('validation');
    if (error.status === 403) return translate('forbidden');
    if (error.status === 429) return translate('rateLimited');
  }
  if (isAppError(error)) {
    if (error.context?.field === 'items' && typeof error.context.maxCount === 'number')
      return translate('collectionFull');
    if (error.code === AuthErrorCode.FORBIDDEN) return translate('forbidden');
    if (error.code === RateLimitErrorCode.RATE_LIMITED) return translate('rateLimited');
    if (isValidationError(error) || error.code === ClientErrorCode.UNPROCESSABLE) return translate('validation');
  }
  return fallback;
}
