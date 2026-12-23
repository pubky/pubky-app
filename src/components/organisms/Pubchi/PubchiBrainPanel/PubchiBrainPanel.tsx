'use client';

import { RotateCcw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Controller } from 'react-hook-form';
import { Badge } from '@/atoms/Badge/Badge';
import { Button } from '@/atoms/Button/Button';
import { Card, CardContent, CardHeader } from '@/atoms/Card/Card';
import { Heading } from '@/atoms/Heading/Heading';
import { Input } from '@/atoms/Input/Input';
import { Label } from '@/atoms/Label/Label';
import { RadioGroup, RadioGroupItem } from '@/atoms/RadioGroup/RadioGroup';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/atoms/Select/Select';
import { Typography } from '@/atoms/Typography/Typography';
import { FIELD_MESSAGE_CLASSES } from '@/config/forms';
import { usePubchiBrainForm } from '@/hooks/usePubchiBrainForm/usePubchiBrainForm';
import {
  BRAIN_FORM_FIELDS,
  hostedModelName,
  type PubchiBrainChoice,
  type PubchiBrainFormData,
} from '@/hooks/usePubchiBrainForm/usePubchiBrainForm.types';
import { PubchiBrainEditor } from '../PubchiBrainEditor/PubchiBrainEditor';

export const PUBCHI_BRAIN_PANEL_SURFACE = 'pubchi-brain-panel';

export type PubchiBrainPanelProps = {
  value: PubchiBrainChoice;
  previous?: PubchiBrainChoice;
  /** Resolves to `false` when nothing was saved. */
  onChange: (next: PubchiBrainChoice) => void | Promise<unknown>;
  onRollback?: () => void | Promise<unknown>;
  saving?: boolean;
} & Omit<React.ComponentProps<typeof PubchiBrainEditor>, 'headingLevel' | 'saving'>;

export function PubchiBrainPanel({
  value,
  previous,
  onChange,
  onRollback,
  saving = false,
  ...editorProps
}: PubchiBrainPanelProps) {
  const ui = useTranslations('PubchiBrainPanel');
  const { form, isSelfHosted, chooseExecution, submit, canSave } = usePubchiBrainForm({ value, onSave: onChange });
  const hostedModel = hostedModelName(value.execution === 'synonym-hosted' ? value.model_id : undefined);

  return (
    <Card
      data-surface={PUBCHI_BRAIN_PANEL_SURFACE}
      data-testid={PUBCHI_BRAIN_PANEL_SURFACE}
      className="border border-border"
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Heading level={3} size="sm">
            {ui('title')}
          </Heading>
          <Badge variant="secondary">{isSelfHosted ? ui('selfHosted') : hostedModel}</Badge>
        </div>
        <Typography size="sm" className="text-muted-foreground">
          {ui('description')}
        </Typography>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <RadioGroup
          value={isSelfHosted ? 'self-hosted' : 'synonym-hosted'}
          onValueChange={(next) => void chooseExecution(next as PubchiBrainFormData['execution'])}
          aria-label={ui('title')}
        >
          <RadioGroupItem
            value="synonym-hosted"
            variant="box"
            label={ui('hosted', { model: hostedModel })}
            description={ui('hostedDescription')}
            disabled={saving}
          />
          <RadioGroupItem
            value="self-hosted"
            variant="box"
            label={ui('ownEndpoint')}
            description={ui('ownEndpointDescription')}
            disabled={saving}
          />
        </RadioGroup>

        {isSelfHosted ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <Controller
              control={form.control}
              name={BRAIN_FORM_FIELDS.PROVIDER_ID}
              render={({ field }) => (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="pubchi-brain-provider">{ui('provider')}</Label>
                  <Select value={field.value} onValueChange={field.onChange} disabled={saving}>
                    <SelectTrigger id="pubchi-brain-provider" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="openai-compatible">{ui('openAiCompatible')}</SelectItem>
                      <SelectItem value="ollama">Ollama</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            />
            <Controller
              control={form.control}
              name={BRAIN_FORM_FIELDS.ENDPOINT}
              render={({ field, fieldState: { error } }) => (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="pubchi-brain-endpoint">{ui('endpoint')}</Label>
                  <Input
                    {...field}
                    id="pubchi-brain-endpoint"
                    type="url"
                    placeholder="http://localhost:11434"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'pubchi-brain-endpoint-error' : 'pubchi-brain-endpoint-hint'}
                    disabled={saving}
                  />
                  <FieldError id="pubchi-brain-endpoint-error" message={error?.message} />
                  <Typography size="sm" id="pubchi-brain-endpoint-hint" className="text-muted-foreground">
                    {ui('endpointHint')}
                  </Typography>
                </div>
              )}
            />
            <Controller
              control={form.control}
              name={BRAIN_FORM_FIELDS.MODEL_ID}
              render={({ field, fieldState: { error } }) => (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="pubchi-brain-model">{ui('modelId')}</Label>
                  <Input
                    {...field}
                    id="pubchi-brain-model"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'pubchi-brain-model-error' : undefined}
                    disabled={saving}
                  />
                  <FieldError id="pubchi-brain-model-error" message={error?.message} />
                </div>
              )}
            />
            <Button type="submit" className="self-start" disabled={saving || !canSave}>
              {ui('save')}
            </Button>
          </form>
        ) : null}

        <Typography size="sm" className="text-muted-foreground">
          {ui('whatIsKept')}
        </Typography>

        {previous && onRollback && JSON.stringify(previous) !== JSON.stringify(value) ? (
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={saving}
            onClick={() => void onRollback()}
          >
            <RotateCcw aria-hidden="true" />
            {ui('usePrevious')}
          </Button>
        ) : null}

        <div className="border-t pt-5" data-testid="pubchi-private-context">
          <PubchiBrainEditor {...editorProps} saving={saving} />
        </div>
      </CardContent>
    </Card>
  );
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <Typography as="small" size="sm" role="alert" id={id} className={FIELD_MESSAGE_CLASSES.error}>
      {message}
    </Typography>
  );
}
