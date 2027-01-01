'use client';

import { Loader2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Controller } from 'react-hook-form';
import { Button } from '@/atoms/Button/Button';
import { Card } from '@/atoms/Card/Card';
import { Container } from '@/atoms/Container/Container';
import { RadioGroup, RadioGroupItem } from '@/atoms/RadioGroup/RadioGroup';
import { Typography } from '@/atoms/Typography/Typography';
import { CONTENT_GUTTER_CLASS } from '@/config/layoutClasses';
import { LEGAL_ENTITY_NAME } from '@/config/legal';
import { useCopyrightForm } from '@/hooks/useCopyrightForm/useCopyrightForm';
import { COPYRIGHT_FORM_FIELDS, COPYRIGHT_ROLES } from '@/hooks/useCopyrightForm/useCopyrightForm.constants';
import type { CopyrightFormData } from '@/hooks/useCopyrightForm/useCopyrightForm.types';
import { useIsHydrated } from '@/hooks/useIsHydrated/useIsHydrated';
import { cn } from '@/libs/utils/utils';
import { ControlledInputField } from '@/molecules/ControlledInputField/ControlledInputField';
import { ControlledTextareaField } from '@/molecules/ControlledTextareaField/ControlledTextareaField';

export function CopyrightForm() {
  const ui = useTranslations('CopyrightForm');
  const { form, onSubmit } = useCopyrightForm();
  const { isSubmitting, errors } = form.formState;
  const roleError = errors.role?.message;
  // The page is server-rendered: the server's time zone is not the visitor's, so the date waits for hydration, and so
  // does submitting, because until then the browser would submit the form natively instead of through `onSubmit`.
  const isHydrated = useIsHydrated();
  const locale = useLocale();
  const currentDate = isHydrated
    ? new Date().toLocaleDateString(locale, { month: '2-digit', day: '2-digit', year: 'numeric' })
    : '';
  return (
    <Container size="container" className={cn('pb-12', CONTENT_GUTTER_CLASS)}>
      {/* POST keeps the personal details out of the URL should the browser ever submit natively. */}
      <form method="post" onSubmit={onSubmit}>
        <Card className="rounded-t-lg rounded-b-none border border-border p-8 md:p-12">
          <Container className="gap-6">
            <Typography as="h1" size="lg">
              {ui('copyrightRemovalRequest')}
            </Typography>

            <Typography size="sm" className="font-normal text-muted-foreground">
              {ui('dateCurrentdate', { currentDate: String(currentDate) })}
            </Typography>

            <Typography size="sm" className="font-normal text-muted-foreground">
              {ui('legalEntityNameSynonym', { LEGAL_ENTITY_NAME: String(LEGAL_ENTITY_NAME) })}
              <br />
              {ui('87AvenidaNorteCalleElMiradorEdificioTorre')}
            </Typography>

            <Container overrideDefaults className="my-3 h-px w-full bg-border" aria-hidden="true" />

            <Container className="gap-6 rounded-lg bg-muted p-4">
              <Typography size="sm" className="font-normal text-muted-foreground">
                {ui('dearSynonym')}
                <br />
                <br />
                {ui('weWriteOnBehalfOf')}
              </Typography>
            </Container>

            <Typography size="md">{ui('rightsOwnerInformation')}</Typography>

            <Controller
              control={form.control}
              name={COPYRIGHT_FORM_FIELDS.ROLE}
              render={({ field }) => (
                <RadioGroup
                  name={field.name}
                  value={field.value ?? ''}
                  onValueChange={field.onChange}
                  onBlur={field.onBlur}
                  disabled={isSubmitting}
                  className="gap-4 xl:auto-cols-fr xl:grid-flow-col"
                  aria-required
                  aria-invalid={Boolean(roleError) || undefined}
                  aria-errormessage={roleError ? 'copyright-role-error' : undefined}
                  aria-describedby={roleError ? 'copyright-role-error' : undefined}
                >
                  <RadioGroupItem value={COPYRIGHT_ROLES.RIGHTS_OWNER} label={ui('iAmTheRightsOwner')} />
                  <RadioGroupItem
                    value={COPYRIGHT_ROLES.REPORTING_ON_BEHALF}
                    label={ui('iAmReportingOnBehalfOfMyOrganization')}
                  />
                </RadioGroup>
              )}
            />

            {roleError && (
              <Typography id="copyright-role-error" size="sm" className="font-normal text-destructive" role="alert">
                {roleError}
              </Typography>
            )}

            <ControlledInputField<CopyrightFormData>
              name="nameOwner"
              control={form.control}
              label={ui('nameOfTheRightsOwner')}
              labelHint={
                <Typography as="span" overrideDefaults className="text-xs normal-case">
                  {' '}
                  {ui('thisMayBeYourFullNameOrThe')}
                </Typography>
              }
              placeholder={ui('nameOfTheRightsOwner')}
              maxLength={50}
              disabled={isSubmitting}
            />

            <Container overrideDefaults className="my-3 h-px w-full bg-border" aria-hidden="true" />

            <Container className="gap-6 rounded-lg bg-muted p-4">
              <Typography size="sm" className="font-normal text-muted-foreground">
                {ui('weHerebyProvideNoticeOfCopyrightInfringementsPursuant')}
              </Typography>
            </Container>

            <Container className="gap-8 xl:flex-row xl:justify-between">
              <ControlledTextareaField<CopyrightFormData>
                name="originalContentUrls"
                control={form.control}
                label={ui('originalContentUrls')}
                placeholder={ui('enterUrlsOfYourOriginalContent')}
                disabled={isSubmitting}
                className="min-w-0"
                textareaClassName="overflow-y-auto overflow-x-hidden break-words"
              />

              <ControlledTextareaField<CopyrightFormData>
                name="briefDescription"
                control={form.control}
                label={ui('briefDescriptionOfYourOriginalContent')}
                placeholder={ui('describeYourOriginalContent')}
                disabled={isSubmitting}
                className="min-w-0"
                textareaClassName="overflow-y-auto overflow-x-hidden"
              />
            </Container>

            <Container overrideDefaults className="my-3 h-px w-full bg-border" aria-hidden="true" />

            <Container className="gap-6 rounded-lg bg-muted p-4">
              <Typography size="sm" className="font-normal text-muted-foreground">
                {ui('itHasComeToCopyrightOwnerSAttention')}
              </Typography>
            </Container>

            <Typography size="md">{ui('infringingWorkDetails')}</Typography>

            <ControlledTextareaField<CopyrightFormData>
              name="infringingContentUrl"
              control={form.control}
              label={ui('infringingContentUrls')}
              placeholder={ui('enterUrlsOfInfringingContent')}
              disabled={isSubmitting}
              className="min-w-0"
              textareaClassName="overflow-y-auto overflow-x-hidden break-words"
            />

            <Container overrideDefaults className="my-3 h-px w-full bg-border" aria-hidden="true" />

            <Container className="gap-6 rounded-lg bg-muted p-4">
              <Typography size="sm" className="font-normal text-muted-foreground">
                {ui('weHaveAGoodFaithBeliefThatThe')}
                <br />
                <br />
                {ui('weThereforeRequestThatYouRemoveOrDisable')}
              </Typography>
            </Container>

            <Typography size="md">{ui('contactInformation')}</Typography>

            <Container className="gap-8 xl:flex-row xl:justify-between">
              <ControlledInputField<CopyrightFormData>
                name="firstName"
                control={form.control}
                label={ui('firstName')}
                placeholder={ui('satoshi')}
                maxLength={30}
                disabled={isSubmitting}
              />

              <ControlledInputField<CopyrightFormData>
                name="lastName"
                control={form.control}
                label={ui('lastName')}
                placeholder={ui('nakamoto')}
                maxLength={30}
                disabled={isSubmitting}
              />
            </Container>

            <Container className="gap-8 xl:flex-row xl:justify-between">
              <ControlledInputField<CopyrightFormData>
                name="email"
                control={form.control}
                label={ui('email')}
                placeholder={ui('emailExampleCom')}
                maxLength={100}
                disabled={isSubmitting}
              />

              <ControlledInputField<CopyrightFormData>
                name="phoneNumber"
                control={form.control}
                label={ui('phoneNumber')}
                placeholder={'000-000-0000'}
                maxLength={30}
                disabled={isSubmitting}
              />
            </Container>

            <Typography size="md">{ui('address')}</Typography>

            <Container className="gap-8 xl:flex-row xl:justify-between">
              <ControlledInputField<CopyrightFormData>
                name="streetAddress"
                control={form.control}
                label={ui('streetAddress')}
                placeholder={ui('streetNumberAndName')}
                maxLength={100}
                disabled={isSubmitting}
              />

              <ControlledInputField<CopyrightFormData>
                name="country"
                control={form.control}
                label={ui('country')}
                placeholder={ui('unitedStates')}
                maxLength={50}
                disabled={isSubmitting}
              />
            </Container>

            <Container className="gap-8 xl:flex-row xl:justify-between">
              <ControlledInputField<CopyrightFormData>
                name="city"
                control={form.control}
                label={ui('city')}
                placeholder={ui('cityName')}
                maxLength={50}
                disabled={isSubmitting}
              />

              <ControlledInputField<CopyrightFormData>
                name="stateProvince"
                control={form.control}
                label={ui('stateProvince')}
                placeholder={ui('stateName')}
                maxLength={50}
                disabled={isSubmitting}
              />
            </Container>

            <ControlledInputField<CopyrightFormData>
              name="zipCode"
              control={form.control}
              label={ui('zipCode')}
              placeholder={'000000'}
              maxLength={20}
              disabled={isSubmitting}
            />

            <Container overrideDefaults className="my-3 h-px w-full bg-border" aria-hidden="true" />

            <Typography as="h2" size="md">
              {ui('signature')}
            </Typography>

            <ControlledInputField<CopyrightFormData>
              name="signature"
              control={form.control}
              label={ui('fullNameAsSignature')}
              placeholder={ui('fullName')}
              maxLength={100}
              disabled={isSubmitting}
            />
          </Container>
        </Card>

        <Card className="rounded-t-none rounded-b-lg border border-t-0 border-border p-8">
          <Container className="flex-row justify-end">
            <Button
              type="submit"
              disabled={isSubmitting || !isHydrated}
              size="lg"
              className="w-auto"
              aria-label={isSubmitting ? ui('submitting') : ui('submitForm')}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                  {ui('submitting')}
                </>
              ) : (
                ui('submitForm')
              )}
            </Button>
          </Container>
        </Card>
      </form>
    </Container>
  );
}
