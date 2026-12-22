import { Audio } from '@/atoms/Audio/Audio';
import { Container } from '@/atoms/Container/Container';
import { getAttachmentMediaSession } from '@/libs/file/attachmentMediaSession';
import type { AttachmentConstructed } from '@/organisms/PostAttachments/PostAttachments.types';

type PostAttachmentsAudiosProps = {
  audios: AttachmentConstructed[];
};

export const PostAttachmentsAudios = ({ audios }: PostAttachmentsAudiosProps) => {
  return (
    <Container className="gap-3">
      {audios.map((a, i) => (
        <Audio
          // Keyed by the file too: another one taking this slot after an edit gets a player of its own.
          key={`${i}-${a.urls.main}`}
          onClick={(e) => {
            e.stopPropagation();
          }}
          src={a.urls.main}
          // The lock screen and the media notification name it by its file.
          mediaSession={getAttachmentMediaSession(a)}
          className="cursor-auto"
        />
      ))}
    </Container>
  );
};
