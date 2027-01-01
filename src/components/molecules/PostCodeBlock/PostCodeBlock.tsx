'use client';

import { ClassAttributes, HTMLAttributes, Suspense, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Check, Clipboard } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ErrorBoundary } from 'react-error-boundary';
import type { ExtraProps } from 'react-markdown';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { cn, copyToClipboard } from '@/libs/utils/utils';

/**
 * The highlighter (prism plus the oneDark theme) is the largest dependency a post body can
 * pull in and only fenced blocks need it, so it loads on demand: an inline `code` span, or a
 * post with no code at all, never fetches the chunk.
 *
 * `ssr` is left on: `ssr: false` makes next/dynamic wrap the module in its own Suspense with a
 * null fallback, which hides the code while the chunk loads. Rendering the plain code instead
 * (below) keeps the text readable and the box at its final height until the chunk lands.
 */
const PostCodeBlockHighlighter = dynamic(() =>
  import('./PostCodeBlockHighlighter').then((module) => module.PostCodeBlockHighlighter),
);

/**
 * Unhighlighted code. Shown while the highlighter chunk loads, and kept if it never loads: a
 * code block must not blank out the text, and a failed chunk must not reach the page's error
 * boundary.
 */
const PostCodeBlockPlain = ({ code }: { code: string }) => (
  // Same padding, font size and line height as the highlighted block (oneDark pads 1em, the
  // post body is text-base at line-height 1.5), so the box does not change height when the
  // chunk lands.
  <pre className="overflow-x-auto rounded-b-md bg-neutral-800 p-4 font-mono text-base leading-normal light:text-white">
    {code}
  </pre>
);

type PostCodeBlockProps = ClassAttributes<HTMLElement> & HTMLAttributes<HTMLElement> & ExtraProps;
export const PostCodeBlock = (props: PostCodeBlockProps) => {
  const ui = useTranslations('PostCodeBlock');
  const [copied, setCopied] = useState(false);
  const { children, className, node: _node, ref: _ref, ...rest } = props;
  const lang = /language-(\w+)/.exec(className || '')?.[1];
  const codeSyntaxHighlight = String(children).replace(/\n$/, '');
  const copyCodeBlock = async () => {
    if (copied) return;
    try {
      await copyToClipboard({
        text: codeSyntaxHighlight,
      });
      setCopied(true);
    } catch {
      // TODO: add error handling
    }
  };
  useEffect(() => {
    if (copied) {
      const timeoutId = setTimeout(() => setCopied(false), 2000);
      return () => clearTimeout(timeoutId);
    }
  }, [copied]);
  return lang ? (
    // Full code block with syntax highlighting and copy functionality (ex. ``` or ```ts).
    // The oneDark body is dark in both themes, so its chrome keeps light text in light mode too.
    <Container overrideDefaults className="max-w-69.5 xsm:max-w-72 sm:max-w-120 md:max-w-168 lg:max-w-130 xl:max-w-175">
      <Container className="flex-row items-center justify-between gap-x-2 rounded-t-md bg-gray-600 px-4 light:text-white">
        <Typography size="sm" className="text-white">
          {lang}
        </Typography>

        <Button
          onClick={(e) => {
            e.stopPropagation();
            copyCodeBlock();
          }}
          variant="ghost"
          size="sm"
          className="hover:bg-transparent hover:opacity-50"
        >
          {copied ? <Check size={16} /> : <Clipboard size={16} />}

          <Typography size="sm" className="text-white">
            {copied ? ui('copied') : ui('copy')}
          </Typography>
        </Button>
      </Container>

      <ErrorBoundary fallback={<PostCodeBlockPlain code={codeSyntaxHighlight} />}>
        <Suspense fallback={<PostCodeBlockPlain code={codeSyntaxHighlight} />}>
          <PostCodeBlockHighlighter {...rest} language={lang} code={codeSyntaxHighlight} />
        </Suspense>
      </ErrorBoundary>
    </Container>
  ) : (
    // Inline code block (ex. ``)
    <code
      {...rest}
      className={cn(
        className,
        'rounded border border-white/10 bg-neutral-800 px-1 font-mono text-orange-500',
        'light:border-border light:bg-secondary light:text-orange-700',
      )}
    >
      {children}
    </code>
  );
};
