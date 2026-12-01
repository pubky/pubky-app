'use client';

import { useState } from 'react';
import { Clipboard, Link } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/atoms/Dialog/Dialog';
import { Label } from '@/atoms/Label/Label';
import { USER_LINK_LABEL_MAX_LENGTH, USER_LINK_URL_MAX_LENGTH } from '@/config/user';
import { useValidationMessage } from '@/i18n/useValidationMessage';
import { copyToClipboard } from '@/libs/utils/utils';
import { InputField } from '@/molecules/InputField/InputField';
import { profileLinkUrlSchema } from '@/pipes/user/user.validator';

const labelSchema = z
  .string()
  .trim()
  .min(1, 'Label is required')
  .max(USER_LINK_LABEL_MAX_LENGTH, `Max ${USER_LINK_LABEL_MAX_LENGTH} characters`)
  .regex(/^[a-zA-Z0-9]+$/, 'Alphanumeric only');
interface DialogAddLinkProps {
  onSave: (label: string, url: string) => void;
  disabled?: boolean;
}
export function DialogAddLink({ onSave, disabled = false }: DialogAddLinkProps) {
  const ui = useTranslations('DialogAddLink');
  const fieldMessage = useValidationMessage();
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const [labelError, setLabelError] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const validateLabel = (value: string) => {
    const result = labelSchema.safeParse(value);
    setLabelError(result.success ? null : (result.error.issues[0]?.message ?? 'Invalid label'));
  };
  const validateUrl = (value: string) => {
    const result = profileLinkUrlSchema.safeParse(value);
    setUrlError(result.success ? null : (result.error.issues[0]?.message ?? 'Invalid URL'));
  };
  const handleSave = () => {
    const trimmedLabel = label.trim();
    const trimmedUrl = url.trim();
    const isLabelValid = labelSchema.safeParse(trimmedLabel).success;
    const isUrlValid = profileLinkUrlSchema.safeParse(trimmedUrl).success;
    if (!isLabelValid) {
      validateLabel(trimmedLabel);
    }
    if (!isUrlValid) {
      validateUrl(trimmedUrl);
    }
    if (!isLabelValid || !isUrlValid) return;
    onSave(trimmedLabel, trimmedUrl);
    setLabel('');
    setUrl('');
    setLabelError(null);
    setUrlError(null);
  };
  const isValid =
    !labelError &&
    !urlError &&
    label.trim().length > 0 &&
    url.trim().length > 0 &&
    labelSchema.safeParse(label.trim()).success &&
    profileLinkUrlSchema.safeParse(url.trim()).success;
  if (disabled) {
    return null;
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          data-cy="edit-profile-add-link-btn"
          variant="secondary"
          className="w-full lg:h-8 lg:w-fit lg:text-xs lg:has-[>svg]:px-3.5"
        >
          <Link className="h-4 w-4" />
          <span>{ui('addLink')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent avoidKeyboard className="w-xl max-w-xl" hiddenTitle={ui('addLink')}>
        <DialogHeader className="pr-6">
          <DialogTitle>{ui('addLink')}</DialogTitle>
        </DialogHeader>

        <Container className="gap-6">
          <Container className="gap-2">
            <Label className="text-xs font-medium tracking-wide text-muted-foreground">{ui('label')}</Label>
            <InputField
              dataCy="add-profile-link-label-input"
              placeholder={ui('twitter')}
              variant="dashed"
              value={label}
              onChange={(e) => {
                const value = e.target.value;
                setLabel(value);
                validateLabel(value);
              }}
              size="lg"
              maxLength={USER_LINK_LABEL_MAX_LENGTH}
              status={labelError ? 'error' : 'default'}
              message={fieldMessage(labelError) ?? undefined}
              messageType={labelError ? 'error' : 'default'}
            />
          </Container>

          <Container className="gap-2">
            <Label className="text-xs font-medium tracking-wide text-muted-foreground">{ui('url')}</Label>
            <InputField
              dataCy="add-profile-link-url-input"
              placeholder={'https://twitter.com/satoshi'}
              variant="dashed"
              value={url}
              onChange={(e) => {
                const value = e.target.value;
                setUrl(value);
                validateUrl(value);
              }}
              size="lg"
              maxLength={USER_LINK_URL_MAX_LENGTH}
              icon={<Clipboard className="h-4 w-4" />}
              iconPosition="right"
              onClickIcon={async () => {
                try {
                  await copyToClipboard({
                    text: url,
                  });
                } catch {}
              }}
              status={urlError ? 'error' : 'default'}
              message={fieldMessage(urlError) ?? undefined}
              messageType={urlError ? 'error' : 'default'}
            />
          </Container>
        </Container>

        <DialogFooter className="flex-row gap-4">
          <DialogClose asChild>
            <Button
              variant="outline"
              size="lg"
              className="sm:size-default flex-1 rounded-full border border-border bg-background"
            >
              {ui('cancel')}
            </Button>
          </DialogClose>
          <DialogClose asChild>
            <Button
              data-cy="add-profile-link-submit-btn"
              size="lg"
              className="sm:size-default flex-1 rounded-full border-brand text-brand"
              onClick={handleSave}
              disabled={!isValid}
            >
              {ui('saveLink')}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
