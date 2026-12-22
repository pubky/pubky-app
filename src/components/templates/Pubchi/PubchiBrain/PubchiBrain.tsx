'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { PubchiBrainEditor } from '@/components/organisms/Pubchi/PubchiBrainEditor/PubchiBrainEditor';
import { usePubchiEnrollment } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment';
import { ContentLayout } from '@/organisms/ContentLayout/ContentLayout';

export function PubchiBrain() {
  const ui = useTranslations('PubchiBrain');
  const router = useRouter();
  const { context, contextState, contextEditable, reapprove, retryLoad, loading, saveContext } = usePubchiEnrollment();

  return (
    <ContentLayout
      showLeftSidebar={false}
      showRightSidebar={false}
      showLeftMobileButton={false}
      showRightMobileButton={false}
      disableWideShellLayout
    >
      <main className="mx-auto flex w-full max-w-2xl min-w-0 flex-col gap-6">
        <Button type="button" variant="ghost" className="self-start" onClick={() => router.back()}>
          {ui('back')}
        </Button>
        <PubchiBrainEditor
          headingLevel={1}
          context={context}
          contextState={contextState}
          onRetryLoad={retryLoad}
          contextEditable={contextEditable}
          saving={loading}
          onSaveContext={saveContext}
          onReapprove={reapprove}
        />
      </main>
    </ContentLayout>
  );
}
