import { fireEvent, render, screen } from '@testing-library/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogWelcome } from './DialogWelcome';

const { mockGetAvatarUrl, mockCopyToClipboard, mockSetShowWelcomeDialog } = vi.hoisted(() => ({
  mockGetAvatarUrl: vi.fn((pubky: string) => `https://mocked.avatar/${pubky}`),
  mockCopyToClipboard: vi.fn(),
  mockSetShowWelcomeDialog: vi.fn(),
}));

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: vi.fn(() => ({
    currentUserPubky: 'test-pubky-123',
  })),
}));
vi.mock('@/stores/onboarding/onboarding.store', () => ({
  useOnboardingStore: vi.fn(() => ({
    showWelcomeDialog: true,
    setShowWelcomeDialog: mockSetShowWelcomeDialog,
  })),
}));
vi.mock('@/controllers/profile/profile', () => ({
  ProfileController: {
    read: vi.fn(() =>
      Promise.resolve({
        name: 'Test User',
        bio: 'Test bio',
        image: 'test-image.jpg',
      }),
    ),
  },
}));
vi.mock('@/controllers/file/file', () => ({
  FileController: {
    getAvatarUrl: mockGetAvatarUrl,
  },
}));

// Mock dexie-react-hooks
vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: vi.fn(() => {
    // useLiveQuery returns the resolved value directly (not a Promise)
    // The callback is async, but useLiveQuery handles the async internally
    return {
      name: 'Test User',
      bio: 'Test bio',
      image: 'test-image.jpg',
      indexed_at: 1234567890,
    };
  }),
}));

// Mock hooks
vi.mock('@/hooks/useCopyToClipboard/useCopyToClipboard', () => ({
  useCopyToClipboard: vi.fn(() => ({
    copyToClipboard: mockCopyToClipboard,
  })),
}));

// Mock atoms
vi.mock('@/atoms/Button/Button', () => {
  return {
    Button: ({
      children,
      onClick,
      variant,
      className,
      size,
      id,
    }: {
      children: React.ReactNode;
      onClick?: () => void;
      variant?: string;
      className?: string;
      size?: string;
      id?: string;
    }) => (
      <button
        data-testid={variant === 'secondary' ? 'button-secondary' : 'button-primary'}
        onClick={onClick}
        data-variant={variant}
        className={className}
        data-size={size}
        id={id}
      >
        {children}
      </button>
    ),
  };
});

vi.mock('@/atoms/Card/Card', () => {
  return {
    Card: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div data-testid="card" className={className}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/atoms/Container/Container', () => {
  return {
    Container: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div data-testid="container" className={className}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/atoms/Typography/Typography', () => {
  return {
    Typography: ({
      children,
      className,
      size,
    }: {
      children: React.ReactNode;
      as?: React.ElementType;
      className?: string;
      size?: string;
    }) => {
      return (
        <p data-testid="typography" data-size={size} className={className}>
          {children}
        </p>
      );
    },
  };
});

// Mock organisms
vi.mock('@/organisms/AvatarWithFallback/AvatarWithFallback', () => {
  return {
    AvatarWithFallback: ({
      avatarUrl,
      name,
      className,
      fallbackClassName,
    }: {
      avatarUrl?: string;
      name?: string;
      className?: string;
      fallbackClassName?: string;
    }) => (
      <div
        data-testid="avatar-with-fallback"
        data-avatar-url={avatarUrl}
        data-name={name}
        className={className}
        data-fallback-class={fallbackClassName}
      />
    ),
  };
});

// Mock molecules
vi.mock('@/molecules/Toaster/toast');

describe('DialogWelcome', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders with user data from hooks', () => {
    render(<DialogWelcome />);

    const dialog = screen.getByRole('dialog', { name: 'Welcome to Pubky!' });
    const content = screen.getByTestId('dialog-content');
    const header = screen.getByTestId('dialog-header');
    const title = screen.getByTestId('dialog-title');

    expect(dialog).toBeInTheDocument();
    expect(content).toBeInTheDocument();
    expect(header).toBeInTheDocument();
    expect(title).toBeInTheDocument();
    expect(document.querySelectorAll('#welcome-title')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { name: 'Welcome to Pubky!' })).toHaveLength(1);
    expect(screen.getByText('Test User')).toBeInTheDocument();
    expect(screen.getByText('Test bio')).toBeInTheDocument();
  });

  it('calls setShowWelcomeDialog when explore button is clicked', () => {
    render(<DialogWelcome />);

    const exploreButton = screen.getByText('Explore Pubky');
    fireEvent.click(exploreButton);

    expect(mockSetShowWelcomeDialog).toHaveBeenCalledWith(false);
  });

  it('calls copyToClipboard when copy button is clicked', () => {
    render(<DialogWelcome />);

    const copyButton = screen.getByTestId('button-secondary');
    fireEvent.click(copyButton);

    expect(mockCopyToClipboard).toHaveBeenCalledWith('pubkytest-pubky-123');
  });

  it('uses generated avatar url when user has image', () => {
    render(<DialogWelcome />);
    expect(mockGetAvatarUrl).toHaveBeenCalledWith('test-pubky-123', 1234567890);
  });

  it('does not generate avatar url when user has no image', () => {
    vi.mocked(useLiveQuery).mockReturnValue({
      name: 'Test User',
      bio: 'Test bio',
      image: null,
      indexed_at: 1234567890,
    });

    mockGetAvatarUrl.mockClear();
    render(<DialogWelcome />);

    expect(mockGetAvatarUrl).not.toHaveBeenCalled();
  });
});
