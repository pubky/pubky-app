import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Iframe } from '@/atoms/Iframe/Iframe';
import { VIDEO_EMBED_PROPS } from './Provider.constants';

export function VideoEmbedFrame({
  provider,
  src,
  videoId,
}: {
  provider: 'Vimeo' | 'YouTube';
  src: string;
  videoId: string;
}) {
  const ui = useTranslations('InterfaceText');

  return (
    <Container data-testid={`${provider.toLowerCase()}-aspect-ratio-wrapper`} className="relative pt-[56.25%]">
      <Iframe
        {...VIDEO_EMBED_PROPS}
        sandbox={`${VIDEO_EMBED_PROPS.sandbox} allow-popups-to-escape-sandbox`}
        src={src}
        title={ui('mediaVideo', { provider, id: videoId })}
        data-testid={`${provider} video player`}
        height="auto"
        className="absolute top-0 left-0 h-full w-full"
      />
    </Container>
  );
}
