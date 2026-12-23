'use client';

import { useState } from 'react';
import type { Session } from '@synonymdev/pubky';
import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type Control, Controller } from 'react-hook-form';
import { Button } from '@/atoms/Button/Button';
import { Heading } from '@/atoms/Heading/Heading';
import { Label } from '@/atoms/Label/Label';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { Textarea } from '@/atoms/Textarea/Textarea';
import { Typography } from '@/atoms/Typography/Typography';
import { FIELD_MESSAGE_CLASSES } from '@/config/forms';
import { usePubchiContextForm } from '@/hooks/usePubchiContextForm/usePubchiContextForm';
import {
  CONTEXT_FORM_FIELDS,
  type PubchiContextFormData,
} from '@/hooks/usePubchiContextForm/usePubchiContextForm.types';
import type { PubchiLoadState } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';
import { PRIVATE_CONTEXT_MAX_LENGTH } from '@/libs/pubchi/owner-context';
import type { PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import { DialogRingApproval } from '@/organisms/DialogRingApproval/DialogRingApproval';

export const PUBCHI_BRAIN_EDITOR_SURFACE = 'pubchi-brain-editor';

const PROBLEM_ID = 'pubchi-context-problem';

type PubchiBrainEditorProps = {
  /** The title is the page heading on `/pubchi/brain` and a section heading in Settings. */
  headingLevel?: 1 | 3;
  context?: PubchiOwnerContextV1 | null;
  /** The fields appear only when the saved text is known, so an empty form can never replace it. */
  contextState?: PubchiLoadState;
  onRetryLoad?: () => void;
  contextEditable?: boolean;
  saving?: boolean;
  /** Resolves to `false` when nothing was saved. */
  onSaveContext?: (changes: Partial<PubchiContextFormData>) => void | Promise<unknown>;
  onReapprove?: (session: Session) => void | Promise<unknown>;
  onRequestReapprove?: () => void;
};

export function PubchiBrainEditor({
  headingLevel = 3,
  context,
  contextState = 'ready',
  onRetryLoad,
  contextEditable = true,
  saving = false,
  onSaveContext,
  onReapprove,
  onRequestReapprove,
}: PubchiBrainEditorProps) {
  const ui = useTranslations('PubchiBrainEditor');
  const { form, submit, problem, length, canSave } = usePubchiContextForm({ context, onSave: onSaveContext });
  const [approvalOpen, setApprovalOpen] = useState(false);
  const problemText = {
    secret: ui('looksLikeASecret'),
    'pubky-id': ui('containsPubkyId'),
    'too-long': ui('tooLong', { limit: PRIVATE_CONTEXT_MAX_LENGTH }),
  };

  return (
    <section
      className="flex flex-col gap-5"
      data-surface={PUBCHI_BRAIN_EDITOR_SURFACE}
      data-testid={PUBCHI_BRAIN_EDITOR_SURFACE}
    >
      <div className="flex flex-col gap-1">
        <Heading level={headingLevel} size={headingLevel === 1 ? 'lg' : 'sm'}>
          {ui('title')}
        </Heading>
        <Typography size="sm" className="text-muted-foreground">
          {ui('description')}
        </Typography>
      </div>
      <Typography size="sm" className="flex items-start gap-2 text-muted-foreground">
        <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {ui('privacy')}
      </Typography>
      {!contextEditable ? (
        <div
          className="flex flex-col items-start gap-3 rounded-lg border border-border p-4"
          data-testid="pubchi-brain-gate"
        >
          <Typography size="sm">{ui('needsApproval')}</Typography>
          <Button
            type="button"
            variant="outline"
            disabled={!onReapprove && !onRequestReapprove}
            onClick={() => (onRequestReapprove ? onRequestReapprove() : setApprovalOpen(true))}
          >
            {ui('approve')}
          </Button>
        </div>
      ) : null}
      {contextState === 'loading' ? (
        <div
          role="status"
          aria-label={ui('loading')}
          className="flex flex-col gap-4"
          data-testid="pubchi-context-loading"
        >
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : contextState === 'error' ? (
        <div role="alert" className="flex flex-col items-start gap-3" data-testid="pubchi-context-error">
          <Typography size="sm">{ui('couldNotLoad')}</Typography>
          {onRetryLoad ? (
            <Button type="button" variant="outline" onClick={onRetryLoad}>
              {ui('retry')}
            </Button>
          ) : null}
        </div>
      ) : contextEditable || context ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <ContextField
            control={form.control}
            name={CONTEXT_FORM_FIELDS.ABOUT}
            label={ui('about')}
            hint={ui('aboutHint')}
            placeholder={ui('aboutPlaceholder')}
            readOnly={!contextEditable || saving}
            hasSharedProblem={problem !== null}
          />
          <ContextField
            control={form.control}
            name={CONTEXT_FORM_FIELDS.INSTRUCTIONS}
            label={ui('instructions')}
            hint={ui('instructionsHint')}
            placeholder={ui('instructionsPlaceholder')}
            readOnly={!contextEditable || saving}
            hasSharedProblem={problem !== null}
          />
          <Typography size="xs" className="text-muted-foreground">
            {ui('counter', { length, limit: PRIVATE_CONTEXT_MAX_LENGTH })}
          </Typography>
          {problem ? (
            <Typography as="small" size="sm" role="alert" id={PROBLEM_ID} className={FIELD_MESSAGE_CLASSES.error}>
              {problemText[problem]}
            </Typography>
          ) : null}
          {contextEditable ? (
            <Button type="submit" className="self-start" disabled={saving || !canSave}>
              {ui('save')}
            </Button>
          ) : null}
        </form>
      ) : null}
      {onReapprove && !onRequestReapprove ? (
        <DialogRingApproval
          open={approvalOpen}
          onOpenChange={setApprovalOpen}
          onApproved={(session) => onReapprove(session)}
        />
      ) : null}
    </section>
  );
}

function ContextField({
  control,
  name,
  label,
  hint,
  placeholder,
  readOnly,
  hasSharedProblem,
}: {
  control: Control<PubchiContextFormData>;
  name: keyof PubchiContextFormData;
  label: string;
  hint: string;
  placeholder: string;
  readOnly: boolean;
  hasSharedProblem: boolean;
}) {
  const id = `pubchi-context-${name}`;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState: { error } }) => (
        <div className="flex flex-col gap-2">
          <Label htmlFor={id}>{label}</Label>
          <Typography size="sm" id={`${id}-hint`} className="text-muted-foreground">
            {hint}
          </Typography>
          <Textarea
            {...field}
            id={id}
            readOnly={readOnly}
            placeholder={placeholder}
            aria-invalid={Boolean(error) || hasSharedProblem}
            aria-describedby={[`${id}-hint`, error && `${id}-error`, hasSharedProblem && PROBLEM_ID]
              .filter(Boolean)
              .join(' ')}
            className="min-h-24"
          />
          {error ? (
            <Typography as="small" size="sm" role="alert" id={`${id}-error`} className={FIELD_MESSAGE_CLASSES.error}>
              {error.message}
            </Typography>
          ) : null}
        </div>
      )}
    />
  );
}
