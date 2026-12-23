'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { type Control, Controller } from 'react-hook-form';
import { Button } from '@/atoms/Button/Button';
import { Card, CardContent, CardHeader } from '@/atoms/Card/Card';
import { Heading } from '@/atoms/Heading/Heading';
import { Label } from '@/atoms/Label/Label';
import { RadioGroup, RadioGroupItem } from '@/atoms/RadioGroup/RadioGroup';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/atoms/Select/Select';
import { Switch } from '@/atoms/Switch/Switch';
import { Typography } from '@/atoms/Typography/Typography';
import { usePubchiPreferences } from '@/hooks/usePubchiPreferences/usePubchiPreferences';
import {
  PREFERENCES_FORM_FIELDS,
  PUBCHI_LANGUAGES,
  PUBCHI_SUMMARY_LENGTHS,
  type PubchiPreferencesFormData,
} from '@/hooks/usePubchiPreferences/usePubchiPreferences.types';
import { ControlledInputField } from '@/molecules/ControlledInputField/ControlledInputField';

export const PUBCHI_PREFERENCES_SURFACE = 'pubchi-preferences';

type PubchiPreferencesFormProps = {
  /** Shown while the session may not save. The fields stay readable but cannot be changed. */
  lockedReason?: string;
};

export function PubchiPreferencesForm({ lockedReason }: PubchiPreferencesFormProps) {
  const ui = useTranslations('PubchiPreferencesForm');
  const format = useFormatter();
  const { form, submit, loading, canSave } = usePubchiPreferences();
  const disabled = loading || lockedReason !== undefined;
  const languageLabels = {
    en: ui('english'),
    es: ui('spanish'),
    de: ui('german'),
    fr: ui('french'),
    pt: ui('portuguese'),
  };
  const lengthLabels = { short: ui('short'), medium: ui('medium'), long: ui('long') };
  // Clock hours without a day, so they are formatted in the zone they are written in.
  const hourOptions = Array.from({ length: 24 }, (_, hour) => ({
    value: String(hour),
    label: format.dateTime(Date.UTC(2026, 0, 1, hour), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }),
  }));

  return (
    <Card
      data-surface={PUBCHI_PREFERENCES_SURFACE}
      data-testid={PUBCHI_PREFERENCES_SURFACE}
      className="border border-border"
    >
      <CardHeader>
        <Heading level={3} size="sm">
          {ui('title')}
        </Heading>
        <Typography size="sm" className="text-muted-foreground">
          {ui('public')}
        </Typography>
        {lockedReason ? <Typography size="sm">{lockedReason}</Typography> : null}
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <ControlledInputField
            name={PREFERENCES_FORM_FIELDS.DISPLAY_NAME}
            control={form.control}
            label={ui('name')}
            maxLength={40}
            disabled={disabled}
          />

          <Controller
            control={form.control}
            name={PREFERENCES_FORM_FIELDS.LANGUAGE}
            render={({ field }) => (
              <div className="flex flex-col gap-2">
                <Label htmlFor="pubchi-language">{ui('language')}</Label>
                <Select value={field.value} onValueChange={field.onChange} disabled={disabled}>
                  <SelectTrigger id="pubchi-language" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PUBCHI_LANGUAGES.map((language) => (
                      <SelectItem key={language} value={language}>
                        {languageLabels[language]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          />

          <Controller
            control={form.control}
            name={PREFERENCES_FORM_FIELDS.SUMMARY_LENGTH}
            render={({ field }) => (
              <fieldset className="flex min-w-0 flex-col gap-3" disabled={disabled}>
                <legend className="mb-3 text-sm font-medium">{ui('summaryLength')}</legend>
                <RadioGroup
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={disabled}
                  aria-label={ui('summaryLength')}
                  className="flex flex-wrap gap-x-6"
                >
                  {PUBCHI_SUMMARY_LENGTHS.map((length) => (
                    <RadioGroupItem key={length} value={length} label={lengthLabels[length]} />
                  ))}
                </RadioGroup>
              </fieldset>
            )}
          />

          <SwitchField
            control={form.control}
            name={PREFERENCES_FORM_FIELDS.INCLUDE_DISAGREEMENT}
            label={ui('includeMinorityViews')}
            disabled={disabled}
          />
          <Typography size="sm" className="text-muted-foreground">
            {ui('writtenAnswersOnly')}
          </Typography>

          <SwitchField
            control={form.control}
            name={PREFERENCES_FORM_FIELDS.INCLUDE_SOURCES}
            label={ui('showSources')}
            disabled={disabled}
          />

          <SwitchField
            control={form.control}
            name={PREFERENCES_FORM_FIELDS.PROACTIVE_ENABLED}
            label={ui('dailyCatchUp')}
            description={ui('dailyCatchUpDescription')}
            disabled={disabled}
          />
          <HourField
            control={form.control}
            name={PREFERENCES_FORM_FIELDS.QUIET_HOURS_START}
            label={ui('quietHoursStart')}
            options={hourOptions}
            disabled={disabled}
          />
          <HourField
            control={form.control}
            name={PREFERENCES_FORM_FIELDS.QUIET_HOURS_END}
            label={ui('quietHoursEnd')}
            options={hourOptions}
            disabled={disabled}
          />
          <Typography size="sm" className="text-muted-foreground">
            {ui('quietHoursDescription')}
          </Typography>

          <Button type="submit" className="self-start" disabled={disabled || !canSave}>
            {ui('save')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function SwitchField({
  control,
  name,
  label,
  description,
  disabled,
}: {
  control: Control<PubchiPreferencesFormData>;
  name: 'include_sources' | 'include_disagreement' | 'proactive_enabled';
  label: string;
  description?: string;
  disabled: boolean;
}) {
  const id = `pubchi-${name}`;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <Label htmlFor={id}>{label}</Label>
            {description ? (
              <Typography size="sm" id={`${id}-description`} className="text-muted-foreground">
                {description}
              </Typography>
            ) : null}
          </div>
          <Switch
            id={id}
            checked={field.value}
            onCheckedChange={field.onChange}
            disabled={disabled}
            aria-describedby={description ? `${id}-description` : undefined}
          />
        </div>
      )}
    />
  );
}

function HourField({
  control,
  name,
  label,
  options,
  disabled,
}: {
  control: Control<PubchiPreferencesFormData>;
  name: 'quiet_hours_start' | 'quiet_hours_end';
  label: string;
  options: Array<{ value: string; label: string }>;
  disabled: boolean;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor={`pubchi-${name}`}>{label}</Label>
          <Select
            value={String(field.value)}
            onValueChange={(value) => field.onChange(Number(value))}
            disabled={disabled}
          >
            <SelectTrigger id={`pubchi-${name}`} className="w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    />
  );
}
