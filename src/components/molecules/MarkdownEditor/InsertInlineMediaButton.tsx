'use client';

import { ButtonWithTooltip, readOnly$ } from '@mdxeditor/editor';
import { useCellValue, usePublisher } from '@mdxeditor/gurx';
import { useTranslations } from 'next-intl';
import type { InlineNonImageMediaKind } from '@/libs/file/inlineMediaKind';
import { INLINE_MEDIA_ICONS } from './InitializedMDXEditor.constants';
import { openNewInlineMediaDialog$ } from './inlineMediaPlugin';

/** Rich-text toolbar button that opens the insert dialog for one non-image media kind, next to `InsertImage`. */
export function InsertInlineMediaButton({ mediaKind }: { mediaKind: InlineNonImageMediaKind }) {
  const mediaText = useTranslations('EditorMedia');
  const readOnly = useCellValue(readOnly$);
  const openDialog = usePublisher(openNewInlineMediaDialog$);
  const Icon = INLINE_MEDIA_ICONS[mediaKind];

  return (
    <ButtonWithTooltip
      title={mediaText(`${mediaKind}_insert`)}
      disabled={readOnly}
      onClick={() => openDialog(mediaKind)}
      data-testid={`insert-inline-${mediaKind}`}
    >
      <Icon className="size-6" />
    </ButtonWithTooltip>
  );
}
