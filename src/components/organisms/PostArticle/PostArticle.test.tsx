import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileVariant } from '@/services/nexus/file/file.types';
import type { AttachmentConstructed } from '../PostAttachments/PostAttachments.types';
import { PostArticle } from './PostArticle';

// Mock hooks
const mockUsePostArticle = vi.fn();
const mockHandleLinkClick = vi.fn();
const mockSetDialogOpen = vi.fn();

vi.mock('@/hooks/usePostArticle/usePostArticle', () => ({
  usePostArticle: (params: { content: string; attachments: string[]; coverImageVariant: FileVariant }) =>
    mockUsePostArticle(params),
}));

vi.mock('@/hooks/useLinkConfirmation/useLinkConfirmation', () => ({
  useLinkConfirmation: () => ({
    dialogOpen: false,
    setDialogOpen: mockSetDialogOpen,
    clickedLink: '',
    handleLinkClick: mockHandleLinkClick,
  }),
}));

// Mock atoms
vi.mock('@/atoms/Container/Container', () => {
  return {
    Container: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div data-testid="container" className={className}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/atoms/Image/Image', () => {
  return {
    Image: ({
      src,
      alt,
      className,
      width,
      height,
    }: {
      src: string;
      alt: string;
      className?: string;
      width?: number;
      height?: number;
    }) => <img data-testid="cover-image" src={src} alt={alt} className={className} width={width} height={height} />,
  };
});

vi.mock('@/atoms/Typography/Typography', () => {
  return {
    Typography: ({ children, size, className }: { children: React.ReactNode; size?: string; className?: string }) => (
      <span data-testid="typography" data-size={size} className={className}>
        {children}
      </span>
    ),
  };
});

// Mock molecules
vi.mock('@/molecules/PostText/PostText', () => {
  return {
    PostText: ({
      content,
      isArticle,
      fullArticle,
      articleMedia,
      onLinkClick,
      className,
    }: {
      content: string;
      isArticle?: boolean;
      fullArticle?: boolean;
      articleMedia?: unknown;
      onLinkClick?: (url: string, e: React.MouseEvent) => void;
      className?: string;
    }) => (
      <div
        data-testid="post-text"
        data-is-article={isArticle}
        data-full-article={String(Boolean(fullArticle))}
        data-article-media={articleMedia ? JSON.stringify(articleMedia) : undefined}
        data-has-link-click={!!onLinkClick}
        className={className}
      >
        {content}
      </div>
    ),
  };
});

// Mock organisms
vi.mock('@/organisms/DialogCheckLink/DialogCheckLink', () => {
  return {
    DialogCheckLink: ({
      open,
      onOpenChangeAction,
      linkUrl,
    }: {
      open: boolean;
      onOpenChangeAction: (open: boolean) => void;
      linkUrl: string;
    }) => (
      <div data-testid="dialog-check-link" data-open={open} data-link-url={linkUrl}>
        <button data-testid="dialog-close" onClick={() => onOpenChangeAction(false)}>
          Close
        </button>
      </div>
    ),
  };
});

describe('PostArticle', () => {
  const defaultProps = {
    content: '{"title":"Test Article Title","body":"This is the article body content."}',
    attachments: ['pubky://user/pub/pubky.app/files/file-123'],
    localAttachments: undefined,
  };

  const mockLocalImageAttachment: AttachmentConstructed = {
    type: 'image/png',
    name: 'Local Cover Image',
    urls: {
      main: 'blob:http://localhost/local-cover-image',
    },
  } as AttachmentConstructed;

  const mockHookReturnWithImage = {
    title: 'Test Article Title',
    body: 'This is the article body content.',
    coverImage: {
      src: 'https://example.com/cover-image.jpg',
      alt: 'Cover Image',
    },
    isCoverPending: false,
    isCoverLoading: false,
  };

  const mockHookReturnWithoutImage = {
    title: 'Test Article Title',
    body: 'This is the article body content.',
    coverImage: null,
    isCoverPending: false,
    isCoverLoading: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUsePostArticle.mockReturnValue(mockHookReturnWithImage);
  });

  it('keeps Cards pending while the cover metadata resolves and releases missing covers', () => {
    mockUsePostArticle.mockReturnValue({ ...mockHookReturnWithoutImage, isCoverLoading: true });
    const props = {
      content: 'article',
      attachments: ['cover'],
      localAttachments: undefined,
      presentation: 'cards' as const,
    };
    const { container, rerender } = render(<PostArticle {...props} />);
    expect(container.querySelector('[data-post-content-pending]')).not.toBeNull();
    mockUsePostArticle.mockReturnValue({ ...mockHookReturnWithoutImage, isCoverLoading: false });
    rerender(<PostArticle {...props} />);
    expect(container.querySelector('[data-post-content-pending]')).toBeNull();
  });

  describe('Rendering', () => {
    it('renders article with title and body', () => {
      render(<PostArticle {...defaultProps} />);

      expect(screen.getByTestId('typography')).toBeInTheDocument();
      expect(screen.getByText('Test Article Title')).toBeInTheDocument();
      expect(screen.getByTestId('post-text')).toBeInTheDocument();
      expect(screen.getByText('This is the article body content.')).toBeInTheDocument();
    });

    it('renders cover image when available', () => {
      render(<PostArticle {...defaultProps} />);

      const image = screen.getByTestId('cover-image');
      expect(image).toBeInTheDocument();
      expect(image).toHaveAttribute('src', 'https://example.com/cover-image.jpg');
      expect(image).toHaveAttribute('alt', 'Cover Image');
    });

    it('does not render cover image when not available', () => {
      mockUsePostArticle.mockReturnValue(mockHookReturnWithoutImage);

      render(<PostArticle {...defaultProps} />);

      expect(screen.queryByTestId('cover-image')).not.toBeInTheDocument();
    });

    it('applies custom className to container', () => {
      render(<PostArticle {...defaultProps} className="custom-class" />);

      const containers = screen.getAllByTestId('container');
      expect(containers[0]).toHaveClass('custom-class');
    });

    it('passes isArticle prop to PostText', () => {
      render(<PostArticle {...defaultProps} />);

      const postText = screen.getByTestId('post-text');
      expect(postText).toHaveAttribute('data-is-article', 'true');
    });

    it('limits article preview copy to three lines', () => {
      render(<PostArticle {...defaultProps} />);

      expect(screen.getByTestId('post-text')).toHaveClass('line-clamp-3');
    });

    it('passes onLinkClick handler to PostText', () => {
      render(<PostArticle {...defaultProps} />);

      const postText = screen.getByTestId('post-text');
      expect(postText).toHaveAttribute('data-has-link-click', 'true');
    });

    it('renders DialogCheckLink dialog', () => {
      render(<PostArticle {...defaultProps} />);

      const dialog = screen.getByTestId('dialog-check-link');
      expect(dialog).toBeInTheDocument();
      expect(dialog).toHaveAttribute('data-open', 'false');
    });

    it('renders an xl title with a size-5 newspaper icon and gap-2', () => {
      render(<PostArticle {...defaultProps} />);

      const typography = screen.getByTestId('typography');
      const titleRow = typography.parentElement;
      const newspaperIcon = titleRow?.querySelector('.lucide-newspaper');

      expect(typography).toHaveClass('text-xl');
      expect(titleRow).toHaveClass('gap-2');
      expect(newspaperIcon).toHaveClass('size-5');
    });
  });

  describe('Hook Integration', () => {
    it('keeps the Cards cover above the excerpt, full bleed, cropped to 16:9 whatever its own ratio', () => {
      mockUsePostArticle.mockReturnValue({
        ...mockHookReturnWithImage,
        coverImage: { ...mockHookReturnWithImage.coverImage, width: 600, height: 900 },
      });
      render(<PostArticle {...defaultProps} presentation="cards" />);
      const image = screen.getByTestId('cover-image');
      expect(image).toHaveClass('order-first', '-mx-6', 'max-w-none', 'aspect-video', 'object-cover', 'object-center');
      expect(image).not.toHaveClass('object-contain');
      expect(image).not.toHaveClass('max-h-160');
      expect(image).toHaveAttribute('width', '600');
      expect(image).toHaveAttribute('height', '900');
    });

    it('calls usePostArticle with correct parameters', () => {
      render(<PostArticle {...defaultProps} />);

      expect(mockUsePostArticle).toHaveBeenCalledWith({
        content: defaultProps.content,
        attachments: defaultProps.attachments,
        localAttachments: undefined,
        pendingAttachments: [],
        coverImageVariant: FileVariant.FEED,
      });
    });

    it('calls usePostArticle with empty attachments', () => {
      render(<PostArticle content={defaultProps.content} attachments={[]} localAttachments={undefined} />);

      expect(mockUsePostArticle).toHaveBeenCalledWith({
        content: defaultProps.content,
        attachments: [],
        localAttachments: undefined,
        pendingAttachments: [],
        coverImageVariant: FileVariant.FEED,
      });
    });

    it('calls usePostArticle with multiple attachments', () => {
      const multipleAttachments = [
        'pubky://user/pub/pubky.app/files/file-123',
        'pubky://user/pub/pubky.app/files/file-456',
      ];

      render(
        <PostArticle content={defaultProps.content} attachments={multipleAttachments} localAttachments={undefined} />,
      );

      expect(mockUsePostArticle).toHaveBeenCalledWith({
        content: defaultProps.content,
        attachments: multipleAttachments,
        localAttachments: undefined,
        pendingAttachments: [],
        coverImageVariant: FileVariant.FEED,
      });
    });
  });

  describe('Local Attachments', () => {
    it('hands its local files and pending downloads to the cover rule', () => {
      const pendingAttachments = [{ slot: 0, type: 'image/png' }];

      render(
        <PostArticle
          {...defaultProps}
          localAttachments={[mockLocalImageAttachment]}
          pendingAttachments={pendingAttachments}
        />,
      );

      expect(mockUsePostArticle).toHaveBeenCalledWith({
        content: defaultProps.content,
        attachments: defaultProps.attachments,
        localAttachments: [mockLocalImageAttachment],
        pendingAttachments,
        coverImageVariant: FileVariant.FEED,
      });
    });

    it('holds the cover box while the cover bytes download', () => {
      mockUsePostArticle.mockReturnValue({ ...mockHookReturnWithoutImage, isCoverPending: true });

      const { container } = render(<PostArticle {...defaultProps} />);

      expect(container.querySelector('[data-slot="skeleton"]')).toBeInTheDocument();
      expect(screen.queryByTestId('cover-image')).not.toBeInTheDocument();
    });

    // The envelope cover and the slot-0 rule are the hook's now (`usePostArticle.test.tsx`,
    // "Envelope cover and the slot-0 rule"): the card only hands it the session's own cover entry.
    it('hands the cover this session published to the cover rule, as its own entry', () => {
      const sessionCover: AttachmentConstructed = {
        type: 'image/png',
        name: 'cover.png',
        urls: { main: 'blob:http://localhost/session-cover' },
      };

      render(<PostArticle {...defaultProps} localAttachments={[mockLocalImageAttachment]} localCover={sessionCover} />);

      expect(mockUsePostArticle).toHaveBeenCalledWith({
        content: defaultProps.content,
        attachments: defaultProps.attachments,
        localAttachments: [mockLocalImageAttachment],
        pendingAttachments: [],
        localCover: sessionCover,
        coverImageVariant: FileVariant.FEED,
      });
    });
  });

  describe('Cover Image Styling', () => {
    it('renders cover image with correct dimensions', () => {
      render(<PostArticle {...defaultProps} />);

      const image = screen.getByTestId('cover-image');
      expect(image).toHaveAttribute('width', '180');
      expect(image).toHaveAttribute('height', '100');
    });

    it('renders cover image with correct styling classes', () => {
      render(<PostArticle {...defaultProps} />);

      const image = screen.getByTestId('cover-image');
      expect(image).toHaveClass('aspect-video');
      expect(image).toHaveClass('h-auto');
      expect(image).toHaveClass('w-full');
      expect(image).toHaveClass('rounded-md');
      expect(image).toHaveClass('object-cover');
      expect(image).toHaveClass('object-center');
      expect(image).toHaveClass('lg:aspect-auto');
      expect(image).toHaveClass('lg:h-25');
      expect(image).toHaveClass('lg:w-45');
      expect(image).toHaveClass('@max-xl/grid:aspect-video!');
      expect(image).toHaveClass('@max-xl/grid:h-auto!');
      expect(image).toHaveClass('@max-xl/grid:w-full!');
    });
  });

  describe('Preview', () => {
    it('keeps the three-line preview', () => {
      render(<PostArticle {...defaultProps} />);

      const text = screen.getByTestId('post-text');
      expect(text).toHaveAttribute('data-full-article', 'false');
      expect(text).toHaveClass('line-clamp-3');
    });

    it('keeps body images out of the preview card, like any article card', () => {
      render(<PostArticle {...defaultProps} localAttachments={[mockLocalImageAttachment]} />);

      expect(screen.getByTestId('post-text')).not.toHaveAttribute('data-article-media');
    });
  });
});
