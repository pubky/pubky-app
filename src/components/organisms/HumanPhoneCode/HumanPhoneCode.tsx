'use client';
import React, { useState } from 'react';
import { ArrowRight, RefreshCcw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Image } from '@/atoms/Image/Image';
import { PageHeader } from '@/atoms/PageHeader/PageHeader';
import { PageSubtitle } from '@/atoms/PageSubtitle/PageSubtitle';
import { Typography } from '@/atoms/Typography/Typography';
import { HomegateController } from '@/controllers/homegate/homegate';
import { cn } from '@/libs/utils/utils';
import { HumanPhoneCodeInput } from '@/molecules/HumanPhoneCodeInput/HumanPhoneCodeInput';
import { IllustratedCard } from '@/molecules/IllustratedCard/IllustratedCard';
import { PageTitle } from '@/molecules/Page/Page';
import { toast } from '@/molecules/Toaster/toast';
import type { HumanPhoneCodeProps } from './HumanPhoneCode.types';

export const HumanPhoneCode = ({ phoneNumber, onBack, onSuccess }: HumanPhoneCodeProps) => {
  const ui = useTranslations('HumanPhoneCode');
  const [code, setCode] = useState<string[]>(['', '', '', '', '', '']);
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);
  const [resendTimer, setResendTimer] = useState<number>(60);
  React.useEffect(() => {
    const intervalId = setInterval(() => {
      setResendTimer((previous) => {
        let newResendTimer = previous - 1;
        if (newResendTimer < 0) {
          newResendTimer = 0;
        }
        return newResendTimer;
      });
    }, 1000);
    return () => clearInterval(intervalId);
  }, []);

  // Verify the code
  async function onVerifyCode() {
    const codeValue = code.join('');
    try {
      setIsVerifyingCode(true);
      const result = await HomegateController.verifySmsCode({
        phoneNumber,
        code: codeValue,
      });
      if (result.valid && result.signupCode) {
        toast({
          title: ui('verificationCodeValid'),
        });
        onSuccess(result.signupCode);
      } else {
        toast({
          variant: 'warning',
          title: ui('verificationCodeInvalidTryAgain'),
        });
        setIsVerifyingCode(false);
      }
    } catch {
      toast({
        variant: 'error',
        description: ui('couldNotVerifyCodeTryAgainLater'),
      });
      setIsVerifyingCode(false);
    }
  }
  const isCodeComplete = code.every((digit) => digit !== '') && code.join('').length === 6;
  return (
    <React.Fragment>
      <PageHeader>
        <PageTitle size="large">
          {ui.rich('title', { accent: (text) => <span className="text-brand">{text}</span> })}
        </PageTitle>
        <PageSubtitle>{ui('weSentA6DigitVerificationCodeTo', { phoneNumber: String(phoneNumber) })}</PageSubtitle>
      </PageHeader>

      {/* Verification code card */}
      <IllustratedCard
        data-testid="human-phone-code-card"
        contentClassName="items-start text-left"
        visual={
          <Image
            priority={true}
            src="/images/sms-verification-code.webp"
            alt={ui('pubkyPadlockRepresentingVerificationCode')}
            className="size-48"
          />
        }
      >
        <div className="flex w-full flex-col items-start gap-3 text-left">
          <Typography as="h3" className="text-2xl leading-[32px] font-semibold text-foreground">
            {ui('verificationCode')}
          </Typography>
          <div className="w-full text-base leading-6 font-medium text-secondary-foreground/80">
            <Typography as="p" overrideDefaults className="leading-6">
              {ui('enterTheCodeYouReceivedOnPhonenumber', { phoneNumber: String(phoneNumber) })}
            </Typography>
            <Typography as="p" overrideDefaults className="leading-6">
              {ui('itWasLikelySentBySmsWhatsappOr')}
            </Typography>
          </div>
        </div>

        <HumanPhoneCodeInput
          value={code}
          onChange={setCode}
          onEnter={() => isCodeComplete && !isVerifyingCode && onVerifyCode()}
        />
      </IllustratedCard>

      {/* Buttons */}
      <Container className={cn('mt-6 flex-row justify-between gap-3 lg:gap-6')}>
        <Button
          data-testid="human-phone-resend-code-btn"
          id="human-phone-back-btn"
          size="lg"
          className="w-full flex-1 rounded-full md:flex-0"
          variant="secondary"
          disabled={resendTimer > 0}
          onClick={onBack}
        >
          <RefreshCcw className="mr-2 h-4 w-4" />
          {resendTimer > 0 ? ui('resendCodeResendtimerS', { resendTimer: String(resendTimer) }) : ui('resendCode')}
        </Button>
        <Button
          data-testid="human-phone-send-code-btn"
          id="human-phone-send-code-btn"
          size="lg"
          className="w-full flex-1 rounded-full md:flex-0"
          variant="default"
          disabled={!isCodeComplete || isVerifyingCode}
          onClick={() => isCodeComplete && !isVerifyingCode && onVerifyCode()}
        >
          <ArrowRight className="mr-2 h-4 w-4" />
          {ui('verifyCode')}
        </Button>
      </Container>
    </React.Fragment>
  );
};
