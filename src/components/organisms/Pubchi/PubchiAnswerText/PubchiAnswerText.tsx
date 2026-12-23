'use client';

import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';
import Markdown, { type UrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getUserProfileUrl } from '@/app/routes';
import { Link } from '@/atoms/Link/Link';
import { useLinkConfirmation } from '@/hooks/useLinkConfirmation/useLinkConfirmation';
import { pubkyUriToAppHref } from '@/libs/pubchi/uri';
import { cn, formatPublicKey } from '@/libs/utils/utils';
import { extractTextFromChildren } from '@/molecules/PostText/PostText.utils';
import { DialogCheckLink } from '@/organisms/DialogCheckLink/DialogCheckLink';

type PubchiAnswerTextProps = {
  text: string;
  currentUserPubky?: string | null;
  /** Names to show in place of keys written as `pubky:<key>`. */
  names?: ReadonlyMap<string, string>;
  className?: string;
};

const ALLOWED_ELEMENTS = ['p', 'strong', 'em', 'ul', 'ol', 'li', 'a', 'code', 'br'];
const KEY_LINK = /^pubky:([ybndrfg8ejkmcpqxot1uwisza345h769]{52})$/;
/** `pubky:<key>` and `pubky://…` written as plain text. Targets and labels of Markdown links are left alone. */
const BARE_PUBKY =
  /(?<!\]\()(?<![\w/[<`])pubky:(?:\/\/)?[ybndrfg8ejkmcpqxot1uwisza345h769]{52}(?!\w)(?:\/[\w./-]*[\w-])?/g;
const ISO_TIMESTAMP = /(?<![\w/=])\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})/g;

const keepSafeUrl: UrlTransform = (url) => (/^(?:https?|pubky):/i.test(url) ? url : '');

/**
 * Service text as React elements: bold, lists and links only. Raw HTML stays visible as text. A link to another site
 * asks first, because its label can name a different address.
 */
export function PubchiAnswerText({ text, currentUserPubky, names, className }: PubchiAnswerTextProps) {
  const locale = useLocale();
  const { dialogOpen, setDialogOpen, clickedLink, handleLinkClick } = useLinkConfirmation();
  const markdown = text
    // next-intl formats in UTC, so use the browser's time zone directly, like `RelativeTimestamp`.
    .replace(ISO_TIMESTAMP, (timestamp) => {
      const date = new Date(timestamp);
      return Number.isNaN(date.getTime())
        ? timestamp
        : date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
    })
    .replace(BARE_PUBKY, (reference) => `[${reference}](${reference})`);

  const linkLabel = (children: ReactNode, pubky: string | undefined): ReactNode => {
    const label = extractTextFromChildren(children);
    if (!label.startsWith('pubky:')) return children;
    if (pubky) return names?.get(pubky) || formatPublicKey({ key: pubky });
    return formatPublicKey({ key: label, length: 24 });
  };

  return (
    <>
      <div
        data-testid="pubchi-answer-text"
        className={cn('flex min-w-0 flex-col gap-2 text-sm font-medium wrap-anywhere text-foreground', className)}
      >
        <Markdown
          allowedElements={ALLOWED_ELEMENTS}
          unwrapDisallowed
          remarkPlugins={[remarkGfm]}
          urlTransform={keepSafeUrl}
          components={{
            p: ({ children }) => <p className="whitespace-pre-line">{children}</p>,
            ul: ({ children }) => <ul className="flex list-disc flex-col gap-1 pl-5">{children}</ul>,
            ol: ({ children, start }) => (
              <ol start={start} className="flex list-decimal flex-col gap-1 pl-5">
                {children}
              </ol>
            ),
            a: ({ children, href = '' }) => {
              const pubky = KEY_LINK.exec(href)?.[1];
              const appHref = pubky
                ? getUserProfileUrl(pubky, currentUserPubky)
                : pubkyUriToAppHref(href, currentUserPubky);
              if (appHref) {
                return (
                  <Link href={appHref} className="underline">
                    {linkLabel(children, pubky)}
                  </Link>
                );
              }
              if (!/^https?:/i.test(href)) return <>{children}</>;
              return (
                <Link href={href} className="underline" onClick={(event) => handleLinkClick(href, event)}>
                  {children}
                </Link>
              );
            },
          }}
        >
          {markdown}
        </Markdown>
      </div>
      {clickedLink ? (
        <DialogCheckLink open={dialogOpen} onOpenChangeAction={setDialogOpen} linkUrl={clickedLink} />
      ) : null}
    </>
  );
}
