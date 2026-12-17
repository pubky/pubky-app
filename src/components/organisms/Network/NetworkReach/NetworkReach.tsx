'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { RadioGroup, RadioGroupItem } from '@/atoms/RadioGroup/RadioGroup';
import { INDEXER_REACH_CHOICES } from '@/config/indexer';
import { IndexerController } from '@/controllers/indexer/indexer';
import type { SocialStats } from '@/libs/indexer/social';
import { followingOf, networkPeopleOf, type ReachFigure, reachFigure } from '../network.controls';
import { formatBytes } from '../network.format';
import { NetworkBlock } from '../NetworkBlock/NetworkBlock';
import { type ConfirmAsk, NetworkConfirm } from '../NetworkConfirm/NetworkConfirm';
import { useIndexSettings } from '../useIndexSettings';

interface NetworkReachProps {
  stats: SocialStats | null;
  /** The first sync still finds the people in reach: no count holds yet. */
  checking: boolean;
}

/** Whose posts this device reads: how many people that is, what a wider network costs, and the choice of it. */
export function NetworkReach({ stats, checking }: NetworkReachProps) {
  const t = useTranslations('NetworkSync');
  const controls = useTranslations('NetworkControls');
  const locale = useLocale();
  const settings = useIndexSettings();
  const [ask, setAsk] = useState<ConfirmAsk | null>(null);
  if (settings === null) return null;

  const count = (value: number) => new Intl.NumberFormat(locale).format(value);
  const figureLine = (figure: ReachFigure): string => {
    switch (figure.known) {
      case 'counting':
        return controls('reachCounting');
      case 'unknown':
        return controls('reachUnknown', { hop: figure.hop });
      case 'counted':
        return t('reachValue', { count: figure.people });
      case 'estimated':
        if (figure.more === 0 && !figure.orMore) return controls('reachSame', { count: figure.now });
        return figure.orMore
          ? controls('reachAboutMore', { count: count(figure.people) })
          : controls('reachAbout', { count: count(figure.people) });
    }
  };

  const choose = (hops: number) => {
    const figure = reachFigure(stats, hops);
    if (hops <= settings.hops || hops < 3) {
      IndexerController.updateLocalIndexSettings({ hops });
      return;
    }
    const known =
      figure.known === 'estimated'
        ? [
            controls('reachConfirmKnown', { people: figureLine(figure), more: count(figure.more) }),
            controls('reachConfirmBytes', { size: formatBytes(figure.bytes, locale) }),
          ]
        : [controls('reachConfirmUnknown')];
    const many = figure.known !== 'estimated' || figure.more > figure.now / 2;
    setAsk({
      title: controls('reachConfirmTitle'),
      body: [...known, ...(many ? [controls('reachConfirmMany')] : []), controls('reachConfirmBackground')].join(' '),
      action: controls('reachConfirmAction'),
      run: () => IndexerController.updateLocalIndexSettings({ hops }),
    });
  };

  const people = stats === null ? 0 : networkPeopleOf(stats);
  const following = stats === null ? 0 : followingOf(stats);
  return (
    <div className="flex w-full flex-col" data-testid="network-reach">
      {checking || stats === null ? (
        <NetworkBlock title={t('reachCheckingTitle')}>{t('reachCheckingBody')}</NetworkBlock>
      ) : (
        <>
          <NetworkBlock title={t('reachValue', { count: people })}>
            {t('reachFollowing', { count: following })}
            {settings.hops > 1 && ` ${t('reachOthers', { count: people - following })}`}
          </NetworkBlock>
          <NetworkBlock title={t('reachNetworkTitle')}>{t('reachNetworkBody')}</NetworkBlock>
        </>
      )}
      <RadioGroup
        aria-label={t('reach')}
        value={String(settings.hops)}
        onValueChange={(value) => choose(Number(value))}
        className="mt-3 w-full gap-3"
      >
        {INDEXER_REACH_CHOICES.map((hops) => (
          <RadioGroupItem
            key={hops}
            id={`network-reach-${hops}`}
            value={String(hops)}
            label={controls('reachChoice', { hops: String(hops) })}
            description={figureLine(reachFigure(stats, hops))}
            variant="box"
          />
        ))}
      </RadioGroup>
      <NetworkConfirm ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}
