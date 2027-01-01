'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Link } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SETTINGS_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Heading } from '@/atoms/Heading/Heading';
import { Typography } from '@/atoms/Typography/Typography';
import { useLinkConfirmation } from '@/hooks/useLinkConfirmation/useLinkConfirmation';
import { getSafeExternalUrl } from '@/libs/utils/safeExternalUrl';
import { getIconFromUrl } from '@/libs/utils/urlToIcon';
import { DialogCheckLink } from '@/organisms/DialogCheckLink/DialogCheckLink';
import type { ProfilePageLinksProps } from './ProfilePageLinks.types';

export function ProfilePageLinks({ links, isOwnProfile = false }: ProfilePageLinksProps) {
  const ui = useTranslations('ProfilePageLinks');
  const router = useRouter();
  const { dialogOpen, setDialogOpen, clickedLink, handleLinkClick } = useLinkConfirmation();
  const handleAddLinkClick = () => {
    router.push(SETTINGS_ROUTES.EDIT);
  };

  // Transform raw links from Nexus into the format we need for rendering
  const transformedLinks = useMemo(
    () =>
      links?.flatMap((link) => {
        const safeUrl = getSafeExternalUrl(link.url);
        if (!safeUrl) return [];

        return {
          icon: getIconFromUrl(safeUrl),
          label: link.title,
          url: safeUrl,
        };
      }) || [],
    [links],
  );
  return (
    <>
      <Container>
        <Heading level={2} size="lg" className="font-light text-muted-foreground">
          {ui('links')}
        </Heading>

        <Container>
          {transformedLinks.map((link, index) => {
            const Icon = link.icon;
            return (
              <a
                key={index}
                href={link.url}
                data-cy={`profile-link-${link.label.toLowerCase()}`}
                onClick={(e) => handleLinkClick(link.url, e)}
                className="flex cursor-pointer items-start gap-2.5 py-1"
              >
                {/* mt-1 centres the 16px icon on the first 24px line, so a wrapped title keeps it at the top. */}
                <Icon size={16} className="mt-1 shrink-0 text-foreground" />
                <Typography
                  as="span"
                  className="min-w-0 flex-1 text-base font-medium wrap-anywhere text-secondary-foreground"
                >
                  {link.label}
                </Typography>
              </a>
            );
          })}
          {transformedLinks.length === 0 && (
            <Typography as="span" className="text-base font-medium text-muted-foreground">
              {ui('noLinksAddedYet')}
            </Typography>
          )}

          {isOwnProfile && (
            <Button
              data-cy="profile-add-link-btn"
              variant="outline"
              size="sm"
              className="mt-2 border border-border bg-glass"
              onClick={handleAddLinkClick}
            >
              <Link size={16} className="text-foreground" />
              <Typography as="span" className="text-sm font-bold">
                {ui('addLink')}
              </Typography>
            </Button>
          )}
        </Container>
      </Container>

      <DialogCheckLink open={dialogOpen} onOpenChangeAction={setDialogOpen} linkUrl={clickedLink} />
    </>
  );
}
