'use client';

import { forwardRef } from 'react';
import dynamic from 'next/dynamic';
import { type MDXEditorMethods, type MDXEditorProps } from '@mdxeditor/editor';
import { Container } from '@/atoms/Container/Container';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import type { MarkdownEditorInlineMedia } from './MarkdownEditor.types';

// Only the next/dynamic fallback sets data-vrt-dynamic-loading so renderForVRT
// waits for the chunk without hanging explicit `isLoading` skeleton renders.
const MarkdownEditorSkeleton = ({ isDynamicLoading }: { isDynamicLoading?: boolean }) => (
  <Container className="flex flex-col" data-vrt-dynamic-loading={isDynamicLoading ? 'true' : undefined}>
    <Skeleton className="h-11 w-full rounded-md" />
    {/* mt-7 aligns the skeleton with the editor placeholder */}
    <Skeleton className="mt-7 h-4 w-3/5 rounded-md" />
  </Container>
);

const Editor = dynamic(() => import('./InitializedMDXEditor'), {
  ssr: false,
  loading: () => <MarkdownEditorSkeleton isDynamicLoading />,
});

type MarkdownEditorProps = MDXEditorProps & {
  inlineMedia?: MarkdownEditorInlineMedia;
  /**
   * Keeps the editor behind its loading skeleton. The composer sets it while the attachment types
   * of an edited article are still resolving: the editor imports markdown once, and a video it
   * cannot yet tell from an image would mount as a broken picture.
   */
  isLoading?: boolean;
};

// This is what is imported by other components. Pre-initialized with plugins & styling, and ready
// to accept other props, including a ref.
export const MarkdownEditor = forwardRef<MDXEditorMethods, MarkdownEditorProps>(({ isLoading, ...props }, ref) =>
  isLoading ? <MarkdownEditorSkeleton /> : <Editor {...props} editorRef={ref} />,
);

MarkdownEditor.displayName = 'MarkdownEditor';
