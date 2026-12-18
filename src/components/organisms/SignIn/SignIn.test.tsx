import React from 'react';
import { Keypair } from '@synonymdev/pubky';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMobileAuth } from '@/hooks/useMobileAuth/useMobileAuth';
import type { PasskeyAttemptResult } from '@/hooks/usePasskeyAuth/usePasskeyAuth.types';
import type { PassportAttemptSettledEvent } from '@/hooks/usePassportAuth/usePassportAuth.types';
import { toast } from '@/molecules/Toaster/toast';
import type { PassportMethodCardProps } from '@/organisms/PassportMethodCard/PassportMethodCard.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { useOnboardingStore } from '@/stores/onboarding/onboarding.store';
import { ONBOARDING_PERSIST_KEY } from '@/stores/persistedKeys';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import { asOpaque } from '@/test-utils/type-assertions';
import spanish from '../../../../messages/es.json';
import { SignInContent, SignInFooter } from './SignIn';

// Mock Next.js router
const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  usePathname: () => '/sign-in',
}));

// Mock Next.js Image
vi.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt, width, height }: { src: string; alt: string; width: number; height: number }) => (
    <img data-testid="next-image" src={src} alt={alt} width={width} height={height} />
  ),
}));

// Mock QRCodeSVG
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ size }: { size: number }) => (
    <img
      data-testid="next-image"
      src="/images/pubky-ring-qr-example.webp"
      alt="Pubky Ring"
      width={size}
      height={size}
    />
  ),
}));

// Mock signIn store state - mutable for per-test customization
let mockSignInState = {
  authUrlResolved: false,
  profileChecked: false,
  bootstrapFetched: false,
  dataPersisted: false,
  homeserverSynced: false,
  error: null,
};

const resetMockSignInState = () => {
  mockSignInState = {
    authUrlResolved: false,
    profileChecked: false,
    bootstrapFetched: false,
    dataPersisted: false,
    homeserverSynced: false,
    error: null,
  };
};

// Mock dependencies
vi.mock('@/stores/signIn/signIn.store', () => ({
  useSignInStore: vi.fn((selector) => {
    if (typeof selector === 'function') {
      return selector(mockSignInState);
    }
    return mockSignInState;
  }),
}));

// Mock useMobileAuth hook - use vi.hoisted so values are available in vi.mock
const { mockFetchUrl, mockCopyAuthUrl, mockOnAuthorizeClick, mockOnAuthorizeBitkitClick } = vi.hoisted(() => ({
  mockFetchUrl: vi.fn(),
  mockCopyAuthUrl: vi.fn().mockResolvedValue(undefined),
  mockOnAuthorizeClick: vi.fn(),
  mockOnAuthorizeBitkitClick: vi.fn(),
}));
vi.mock('@/hooks/useMobileAuth/useMobileAuth', () => ({
  useMobileAuth: vi.fn(() => ({
    url: 'mock-auth-url',
    isLoading: false,
    isExpired: false,
    fetchUrl: mockFetchUrl,
    copyAuthUrl: mockCopyAuthUrl,
    isOpeningRing: false,
    isOpeningBitkit: false,
    onAuthorizeBitkitClick: mockOnAuthorizeBitkitClick,
    onAuthorizeClick: mockOnAuthorizeClick,
  })),
}));

const resetMobileAuthMock = () => {
  vi.mocked(useMobileAuth).mockReturnValue({
    url: 'mock-auth-url',
    isLoading: false,
    isExpired: false,
    fetchUrl: mockFetchUrl,
    copyAuthUrl: mockCopyAuthUrl,
    isOpeningRing: false,
    isOpeningBitkit: false,
    onAuthorizeBitkitClick: mockOnAuthorizeBitkitClick,
    onAuthorizeClick: mockOnAuthorizeClick,
  });
};

// Passport: eligibility defaults to disabled (legacy single-card layout); tests opt in per case.
const passportMocks = vi.hoisted(() => ({
  eligibility: 'disabled' as 'pending' | 'enabled' | 'disabled',
  isPending: false,
  startPassportAuth: vi.fn(),
  lastOptions: null as {
    onAttemptSettled?: (event: PassportAttemptSettledEvent) => void;
  } | null,
}));
vi.mock('@/hooks/usePassportEligibility/usePassportEligibility', () => ({
  usePassportEligibility: () => passportMocks.eligibility,
}));
vi.mock('@/hooks/usePassportAuth/usePassportAuth', () => ({
  usePassportAuth: (options: typeof passportMocks.lastOptions) => {
    passportMocks.lastOptions = options;
    return { startPassportAuth: passportMocks.startPassportAuth, isPending: passportMocks.isPending };
  },
}));

// Passkey: unsupported/not-ready by default (the deep-link button); tests opt in per case.
const passkeyMocks = vi.hoisted(() => ({
  isSupported: false,
  isReady: false,
  shouldRequestHintNow: vi.fn(() => false),
  resetPasskeyReady: vi.fn(),
  needsTap: false,
  isPending: false,
  startPasskeyAuth: vi.fn(),
  continuePasskeyAuth: vi.fn(),
  lastOptions: null as { onAttemptSettled?: (result: PasskeyAttemptResult) => void } | null,
}));
vi.mock('@/hooks/usePasskeyAuth/usePasskeyAuth', () => ({
  usePasskeyAuth: (options: typeof passkeyMocks.lastOptions) => {
    passkeyMocks.lastOptions = options;
    return {
      isSupported: passkeyMocks.isSupported,
      isReady: passkeyMocks.isReady,
      shouldRequestHintNow: passkeyMocks.shouldRequestHintNow,
      resetPasskeyReady: passkeyMocks.resetPasskeyReady,
      needsTap: passkeyMocks.needsTap,
      isPending: passkeyMocks.isPending,
      startPasskeyAuth: passkeyMocks.startPasskeyAuth,
      continuePasskeyAuth: passkeyMocks.continuePasskeyAuth,
    };
  },
}));

const resetPasskeyMocks = () => {
  passkeyMocks.isSupported = false;
  passkeyMocks.isReady = false;
  passkeyMocks.shouldRequestHintNow.mockReset().mockReturnValue(false);
  passkeyMocks.resetPasskeyReady.mockClear();
  passkeyMocks.needsTap = false;
  passkeyMocks.isPending = false;
  passkeyMocks.lastOptions = null;
  passkeyMocks.startPasskeyAuth.mockClear();
  passkeyMocks.continuePasskeyAuth.mockClear();
};

vi.mock('@/organisms/PassportMethodCard/PassportMethodCard', () => ({
  PassportMethodCard: ({ onContinue, isPending, disabled }: PassportMethodCardProps) => (
    <div data-testid="passport-method-card">
      <button data-testid="continue-with-google" onClick={onContinue} disabled={isPending || disabled}>
        {'Continue with Google'}
      </button>
    </div>
  ),
  PassportMethodSection: ({ onContinue, isPending, disabled }: PassportMethodCardProps) => (
    <div data-testid="passport-method-section">
      <button data-testid="continue-with-google" onClick={onContinue} disabled={isPending || disabled}>
        {'Continue with Google'}
      </button>
    </div>
  ),
}));
vi.mock('@/molecules/IllustratedCard/IllustratedCard', () => ({
  IllustratedCard: ({
    children,
    visual,
    'data-testid': testId,
  }: {
    children: React.ReactNode;
    visual?: React.ReactNode;
    'data-testid'?: string;
  }) => (
    <div data-testid={testId ?? 'illustrated-card'}>
      {visual}
      {children}
    </div>
  ),
}));

const resetPassportMocks = () => {
  passportMocks.eligibility = 'disabled';
  passportMocks.isPending = false;
  passportMocks.lastOptions = null;
  passportMocks.startPassportAuth.mockClear();
};

// Mock molecules used by SignInContent
vi.mock('@/molecules/Content/Content', () => {
  return {
    ContentCard: ({ children, layout }: { children: React.ReactNode; layout?: string }) => (
      <div data-testid="content-card" data-layout={layout}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/molecules/Page/Page', () => {
  return {
    PageTitle: ({ children, size }: { children: React.ReactNode; size?: string }) => (
      <h1 data-testid="page-title" data-size={size}>
        {children}
      </h1>
    ),
  };
});

vi.mock('@/molecules/Toaster/toast');

// Mock copyToClipboard function - use vi.hoisted to ensure it's available before vi.mock runs
const { mockCopyToClipboard } = vi.hoisted(() => ({
  mockCopyToClipboard: vi.fn().mockResolvedValue(undefined),
}));

// Mock atoms
vi.mock('@/atoms/Button/Button', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/atoms/Button/Button')>();
  return {
    ...actual,
    Button: ({
      asChild,
      children,
      className,
      size,
      ...props
    }: {
      asChild?: boolean;
      children: React.ReactNode;
      className?: string;
      size?: string;
    } & React.ButtonHTMLAttributes<HTMLButtonElement>) => {
      if (asChild && React.isValidElement(children)) {
        return React.cloneElement(children, {
          ...props,
          'data-testid': 'button',
          className: [className, (children.props as { className?: string }).className].filter(Boolean).join(' '),
        } as Record<string, unknown>);
      }
      return (
        <button data-testid="button" className={className} data-size={size} {...props}>
          {children}
        </button>
      );
    },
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

vi.mock('@/atoms/FooterLinks/FooterLinks', () => {
  return {
    FooterLinks: ({ children }: { children: React.ReactNode }) => <div data-testid="footer-links">{children}</div>,
  };
});

vi.mock('@/atoms/Link/Link', () => {
  return {
    Link: ({
      children,
      href,
      target,
      rel,
    }: {
      children: React.ReactNode;
      href: string;
      target?: string;
      rel?: string;
    }) => (
      <a data-testid="link" href={href} target={target} rel={rel}>
        {children}
      </a>
    ),
  };
});

vi.mock('@/atoms/PageHeader/PageHeader', () => {
  return {
    PageHeader: ({ children }: { children: React.ReactNode }) => <div data-testid="page-header">{children}</div>,
  };
});

vi.mock('@/atoms/PageSubtitle/PageSubtitle', () => {
  return {
    PageSubtitle: ({ children }: { children: React.ReactNode }) => <div data-testid="page-subtitle">{children}</div>,
  };
});

vi.mock('@/atoms/Typography/Typography', () => {
  return {
    Typography: ({
      children,
      as,
      size,
      className,
      overrideDefaults: _overrideDefaults,
      ...props
    }: {
      children: React.ReactNode;
      as?: React.ElementType;
      size?: string;
      className?: string;
      overrideDefaults?: boolean;
    }) => {
      const Tag = as || 'span';
      return React.createElement(
        Tag,
        { 'data-testid': 'typography', className, 'data-size': size, ...props },
        children,
      );
    },
  };
});

describe('SignInContent', () => {
  it.each(['reauth-required', 'temporary-error', 'restoring'] as const)(
    'preserves the browser recovery key on sign-in mount during %s',
    (restoreStatus) => {
      const keypair = Keypair.random();
      const secretKey = Buffer.from(keypair.secret()).toString('hex');
      useAuthStore.setState({ ...authInitialState, currentUserPubky: keypair.publicKey.z32(), restoreStatus });
      useOnboardingStore.setState({ secretKey, mnemonic: 'saved recovery phrase', hasHydrated: true });
      const persisted = localStorage.getItem(ONBOARDING_PERSIST_KEY);
      const { unmount } = render(<SignInContent />);
      expect(useOnboardingStore.getState()).toMatchObject({ secretKey, mnemonic: 'saved recovery phrase' });
      expect(localStorage.getItem(ONBOARDING_PERSIST_KEY)).toBe(persisted);
      unmount();
      useOnboardingStore.getState().reset();
      useAuthStore.setState(authInitialState);
    },
  );

  const originalLocation = window.location;
  const clipboardMock = { writeText: vi.fn().mockResolvedValue(undefined) };

  beforeAll(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: asOpaque<Location>({ ...asOpaque<object>(originalLocation), href: '' }),
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: clipboardMock,
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    window.location.href = '';
    clipboardMock.writeText.mockClear();
    mockCopyToClipboard.mockClear();
    mockCopyAuthUrl.mockClear();
    resetMockSignInState();
    resetMobileAuthMock();
    resetPassportMocks();
  });

  afterAll(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
  });

  it('renders desktop and mobile content containers', async () => {
    await act(async () => {
      render(<SignInContent />);
    });

    const containers = screen.getAllByTestId('container');
    expect(containers.length).toBeGreaterThan(0);

    // Check for desktop container (hidden md:flex)
    const desktopContainer = containers.find((container) => container.className.includes('hidden md:flex'));
    expect(desktopContainer).toBeInTheDocument();

    // Check for mobile container (md:hidden)
    const mobileContainer = containers.find((container) => container.className.includes('md:hidden'));
    expect(mobileContainer).toBeInTheDocument();
  });

  it('renders QR code image in desktop version', async () => {
    await act(async () => {
      render(<SignInContent />);
    });

    // Wait for the component to finish loading and show QR code
    await waitFor(() => {
      const images = screen.getAllByTestId('next-image');
      const qrImage = images.find((img) => img.getAttribute('src') === '/images/pubky-ring-qr-example.webp');
      expect(qrImage).toBeInTheDocument();
    });

    const images = screen.getAllByTestId('next-image');
    const qrImage = images.find((img) => img.getAttribute('src') === '/images/pubky-ring-qr-example.webp');

    expect(qrImage).toHaveAttribute('alt', 'Pubky Ring');
    expect(qrImage).toHaveAttribute('width', '176');
    expect(qrImage).toHaveAttribute('height', '176');
  });

  it('renders scan illustration beside the QR on desktop', async () => {
    await act(async () => {
      render(<SignInContent />);
    });

    expect(screen.getByTestId('sign-in-qr-card')).toBeInTheDocument();
    expect(screen.getByAltText('Pubky Ring phone scanning a QR code')).toHaveAttribute('src', '/images/scan.webp');
  });

  it('renders logo and button in mobile version', async () => {
    await act(async () => {
      render(<SignInContent />);
    });

    // Wait for the component to finish loading
    await waitFor(() => {
      expect(screen.getByText('Continue with Pubky Ring')).toBeInTheDocument();
    });

    const images = screen.getAllByTestId('next-image');
    const logoImage = images.find((img) => img.getAttribute('src') === '/images/logo-pubky-ring.svg');

    expect(logoImage).toBeInTheDocument();
    expect(logoImage).toHaveAttribute('alt', 'Pubky Ring');
    expect(logoImage).toHaveAttribute('width', '137');
    expect(logoImage).toHaveAttribute('height', '30');

    expect(screen.getByRole('button', { name: /Continue with Pubky Ring/i })).toBeInTheDocument();
  });

  it('calls mobile authorize handler when button is tapped', async () => {
    await act(async () => {
      render(<SignInContent />);
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Continue with Pubky Ring/i })).not.toBeDisabled();
    });

    const authorizeButton = screen.getByRole('button', { name: /Continue with Pubky Ring/i });
    await act(async () => {
      fireEvent.click(authorizeButton);
    });

    expect(mockOnAuthorizeClick).toHaveBeenCalledTimes(1);
  });

  it.each(['enabled', 'disabled'] as const)(
    'offers Bitkit with Passport %s using the existing auth hook',
    (eligibility) => {
      passportMocks.eligibility = eligibility;
      render(<SignInContent />);
      fireEvent.click(screen.getByRole('button', { name: 'Continue with Bitkit' }));
      expect(mockOnAuthorizeBitkitClick).toHaveBeenCalledTimes(1);
      expect(mockOnAuthorizeClick).not.toHaveBeenCalled();
      expect(mockFetchUrl).not.toHaveBeenCalled();
    },
  );

  it('allows choosing Bitkit when the Ring deeplink did not open an app', () => {
    vi.mocked(useMobileAuth).mockReturnValue({ ...useMobileAuth(), isOpeningRing: true });
    render(<SignInContent />);
    expect(screen.getByRole('button', { name: 'Opening Pubky Ring...' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Bitkit' }));
    expect(mockOnAuthorizeBitkitClick).toHaveBeenCalledTimes(1);
  });

  it('shows the Bitkit opening state without relabelling Ring', () => {
    vi.mocked(useMobileAuth).mockReturnValue({ ...useMobileAuth(), isOpeningBitkit: true });
    render(<SignInContent />);
    expect(screen.getByRole('button', { name: 'Opening Bitkit...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Continue with Pubky Ring' })).toBeEnabled();
  });

  it('disables both signer buttons before a URL is ready', () => {
    vi.mocked(useMobileAuth).mockReturnValue({ ...useMobileAuth(), url: '' });
    render(<SignInContent />);
    expect(screen.getByRole('button', { name: 'Continue with Pubky Ring' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Continue with Bitkit' })).toBeDisabled();
  });

  // Note: Retry logic and error handling for auth URL generation are now tested
  // in useAuthUrl.test.tsx since that logic was extracted to the hook

  // Note: Unmount cleanup and request deduplication are tested in useAuthUrl.test.tsx

  it('button disabled when loading', async () => {
    vi.mocked(useMobileAuth).mockReturnValue({
      url: '',
      isLoading: true,
      isExpired: false,
      fetchUrl: mockFetchUrl,
      copyAuthUrl: mockCopyAuthUrl,
      isOpeningRing: false,
      isOpeningBitkit: false,
      onAuthorizeBitkitClick: mockOnAuthorizeBitkitClick,
      onAuthorizeClick: mockOnAuthorizeClick,
    });

    await act(async () => {
      render(<SignInContent />);
    });

    const buttons = screen.getAllByRole('button', { name: /Generating/i });
    expect(buttons).toHaveLength(2);
    buttons.forEach((button) => expect(button).toBeDisabled());
  });

  it('renders content cards with column layout', async () => {
    await act(async () => {
      render(<SignInContent />);
    });

    const contentCards = screen.getAllByTestId('content-card');
    contentCards.forEach((card) => {
      expect(card).toHaveAttribute('data-layout', 'column');
    });
  });

  // Note: Loading state tests removed due to complexity with async mocking

  it('copies auth URL to clipboard when QR code is clicked', async () => {
    vi.mocked(useMobileAuth).mockReturnValue({
      url: 'pubkyring://authorize?token=test123',
      isLoading: false,
      isExpired: false,
      fetchUrl: mockFetchUrl,
      copyAuthUrl: mockCopyAuthUrl,
      isOpeningRing: false,
      isOpeningBitkit: false,
      onAuthorizeBitkitClick: mockOnAuthorizeBitkitClick,
      onAuthorizeClick: mockOnAuthorizeClick,
    });

    await act(async () => {
      render(<SignInContent />);
    });

    // Find the QR button by aria-label
    const qrButton = screen.getByLabelText('Copy authentication link');
    await act(async () => {
      fireEvent.click(qrButton);
    });

    expect(mockCopyAuthUrl).toHaveBeenCalled();
    expect(vi.mocked(toast)).toHaveBeenCalledWith({
      variant: 'info',
      title: 'Authentication link copied',
    });
  });

  it('shows error toast when copying auth URL fails', async () => {
    mockCopyAuthUrl.mockRejectedValueOnce(new Error('Clipboard denied'));
    vi.mocked(useMobileAuth).mockReturnValue({
      url: 'pubkyring://authorize?token=test123',
      isLoading: false,
      isExpired: false,
      fetchUrl: mockFetchUrl,
      copyAuthUrl: mockCopyAuthUrl,
      isOpeningRing: false,
      isOpeningBitkit: false,
      onAuthorizeBitkitClick: mockOnAuthorizeBitkitClick,
      onAuthorizeClick: mockOnAuthorizeClick,
    });

    await act(async () => {
      render(<SignInContent />);
    });

    const qrButton = screen.getByLabelText('Copy authentication link');
    await act(async () => {
      fireEvent.click(qrButton);
    });

    expect(mockCopyAuthUrl).toHaveBeenCalled();
    expect(vi.mocked(toast)).toHaveBeenCalledWith({
      variant: 'error',
      description: 'Could not copy to clipboard',
    });
  });

  it('shows the reload affordance when auth flow is expired', async () => {
    vi.mocked(useMobileAuth).mockReturnValue({
      url: '',
      isLoading: false,
      isExpired: true,
      fetchUrl: mockFetchUrl,
      copyAuthUrl: mockCopyAuthUrl,
      isOpeningRing: false,
      isOpeningBitkit: false,
      onAuthorizeBitkitClick: mockOnAuthorizeBitkitClick,
      onAuthorizeClick: mockOnAuthorizeClick,
    });

    await act(async () => {
      render(<SignInContent />);
    });

    const reloadQr = screen.getByLabelText('Reload sign-in QR code');
    expect(reloadQr).toBeEnabled();
    expect(screen.getAllByText('Click to reload').length).toBeGreaterThan(0);
  });

  it('calls fetchUrl when the blurred QR reload is clicked', async () => {
    vi.mocked(useMobileAuth).mockReturnValue({
      url: '',
      isLoading: false,
      isExpired: true,
      fetchUrl: mockFetchUrl,
      copyAuthUrl: mockCopyAuthUrl,
      isOpeningRing: false,
      isOpeningBitkit: false,
      onAuthorizeBitkitClick: mockOnAuthorizeBitkitClick,
      onAuthorizeClick: mockOnAuthorizeClick,
    });

    await act(async () => {
      render(<SignInContent />);
    });

    await act(async () => {
      fireEvent.click(screen.getByLabelText('Reload sign-in QR code'));
    });

    expect(mockFetchUrl).toHaveBeenCalledTimes(1);
  });
});
describe('SignInContent - Pubky Ring passkey', () => {
  const settle = async (result: PasskeyAttemptResult) => {
    await act(async () => {
      passkeyMocks.lastOptions?.onAttemptSettled?.(result);
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetMockSignInState();
    resetMobileAuthMock();
    resetPassportMocks();
    resetPasskeyMocks();
    mockFetchUrl.mockResolvedValue(true);
  });

  afterEach(() => {
    resetPasskeyMocks();
    mockFetchUrl.mockReset();
  });

  it('opens the deep link directly when passkeys are unsupported and does not request the hint', () => {
    render(<SignInContent />);
    expect(useMobileAuth).toHaveBeenCalledWith({ requestPasskeyHint: passkeyMocks.shouldRequestHintNow });
    expect(screen.queryByTestId('passkey-ring-button')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Pubky Ring' }));
    expect(mockOnAuthorizeClick).toHaveBeenCalledTimes(1);
    expect(passkeyMocks.startPasskeyAuth).not.toHaveBeenCalled();
  });

  it('shows the deep-link button and passes the hint getter when supported but state is unset', () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = false;
    passkeyMocks.shouldRequestHintNow.mockReturnValue(true);
    render(<SignInContent />);
    expect(useMobileAuth).toHaveBeenCalledWith({ requestPasskeyHint: passkeyMocks.shouldRequestHintNow });
    expect(screen.queryByTestId('passkey-ring-button')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Pubky Ring' }));
    expect(mockOnAuthorizeClick).toHaveBeenCalledTimes(1);
    expect(passkeyMocks.startPasskeyAuth).not.toHaveBeenCalled();
  });

  it('shows one Ring button that starts the passkey on every tap when state is ready', () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    render(<SignInContent />);
    expect(useMobileAuth).toHaveBeenCalledWith({ requestPasskeyHint: passkeyMocks.shouldRequestHintNow });
    expect(screen.queryByText('Open the Pubky Ring app instead')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Continue with Pubky Ring' })).toHaveLength(1);
    fireEvent.click(screen.getByTestId('passkey-ring-button'));
    fireEvent.click(screen.getByTestId('passkey-ring-button'));
    expect(passkeyMocks.startPasskeyAuth).toHaveBeenCalledTimes(2);
    expect(mockOnAuthorizeClick).not.toHaveBeenCalled();
  });

  it('continues a prepared request on the second tap Safari asks for', () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    passkeyMocks.needsTap = true;
    passkeyMocks.isPending = true;
    render(<SignInContent />);
    fireEvent.click(screen.getByRole('button', { name: 'Tap to open passkeys' }));
    expect(passkeyMocks.continuePasskeyAuth).toHaveBeenCalledTimes(1);
    expect(passkeyMocks.startPasskeyAuth).not.toHaveBeenCalled();
  });

  it('offers the deep link through a persistent hint toast on passkey-failed and resets ready only when Open is pressed, before opening Ring', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    const dismiss = vi.fn();
    vi.mocked(toast).mockReturnValueOnce({ dismiss });
    const callOrder: string[] = [];
    passkeyMocks.resetPasskeyReady.mockImplementation(() => callOrder.push('reset'));
    mockOnAuthorizeClick.mockImplementation(() => callOrder.push('open'));
    render(<SignInContent />);

    await settle('passkey-failed');

    expect(mockFetchUrl).toHaveBeenCalledTimes(1);
    expect(mockOnAuthorizeClick).not.toHaveBeenCalled();
    expect(passkeyMocks.resetPasskeyReady).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'info',
        description: 'Passkey not working? Tap to open Pubky Ring',
        persistent: true,
        action: expect.objectContaining({ label: 'Open', altText: 'Open the Pubky Ring app' }),
      }),
    );

    const [{ action }] = vi.mocked(toast).mock.calls[0];
    action?.onClick();
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(passkeyMocks.resetPasskeyReady).toHaveBeenCalledTimes(1);
    expect(mockOnAuthorizeClick).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(['reset', 'open']);
  });

  it('localizes passkey button labels and uses the latest locale for the async fallback toast', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    let resolveFetch!: (ready: boolean) => void;
    mockFetchUrl.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        resolveFetch = resolve;
      }),
    );

    const { rerender } = render(<SignInContent />);
    act(() => passkeyMocks.lastOptions?.onAttemptSettled?.('passkey-failed'));

    switchTestTranslationsToSpanish();
    rerender(<SignInContent />);
    expect(screen.getByTestId('passkey-ring-button')).toHaveTextContent(spanish.SignIn.continueWithPubkyRing);

    passkeyMocks.isPending = true;
    rerender(<SignInContent />);
    expect(screen.getByTestId('passkey-ring-button')).toHaveTextContent(spanish.SignIn.waitingForPubkyRing);

    passkeyMocks.needsTap = true;
    rerender(<SignInContent />);
    expect(screen.getByTestId('passkey-ring-button')).toHaveTextContent(spanish.SignIn.tapToOpenPasskeys);

    vi.mocked(useMobileAuth).mockReturnValue({ ...useMobileAuth(), isOpeningRing: true });
    rerender(<SignInContent />);
    expect(screen.getByTestId('passkey-ring-button')).toHaveTextContent(spanish.SignIn.openingPubkyRing);

    await act(async () => {
      resolveFetch(true);
      await Promise.resolve();
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'info',
        description: spanish.SignIn.passkeyFallbackDescription,
        persistent: true,
        action: expect.objectContaining({
          label: spanish.SignIn.openPubkyRingAction,
          altText: spanish.SignIn.openPubkyRingActionAlt,
        }),
      }),
    );
  });

  it('dismisses the persistent hint toast on successful sign-in (authUrlResolved or session/superseded) without resetting ready', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    const firstDismiss = vi.fn();
    const secondDismiss = vi.fn();
    vi.mocked(toast).mockReturnValueOnce({ dismiss: firstDismiss }).mockReturnValueOnce({ dismiss: secondDismiss });

    const { rerender } = render(<SignInContent />);
    await settle('passkey-failed');
    expect(firstDismiss).not.toHaveBeenCalled();

    await settle('session');
    expect(firstDismiss).toHaveBeenCalledTimes(1);
    expect(passkeyMocks.resetPasskeyReady).not.toHaveBeenCalled();

    await settle('passkey-failed');
    expect(secondDismiss).not.toHaveBeenCalled();

    mockSignInState.authUrlResolved = true;
    rerender(<SignInContent />);
    expect(secondDismiss).toHaveBeenCalledTimes(1);
    expect(passkeyMocks.resetPasskeyReady).not.toHaveBeenCalled();
  });

  it('opens the deep link with the handler from the latest render', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    const { rerender } = render(<SignInContent />);
    await settle('passkey-failed');

    const latestAuthorize = vi.fn();
    vi.mocked(useMobileAuth).mockReturnValue({ ...useMobileAuth(), onAuthorizeClick: latestAuthorize });
    rerender(<SignInContent />);

    vi.mocked(toast).mock.calls[0][0].action?.onClick();
    expect(latestAuthorize).toHaveBeenCalledTimes(1);
    expect(mockOnAuthorizeClick).not.toHaveBeenCalled();
  });

  it('regenerates the request without the hint when a later step failed', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    render(<SignInContent />);
    await settle('failed');
    expect(mockFetchUrl).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
  });

  it.each(['session', 'superseded'] as const)('leaves the page alone on %s', async (result) => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    render(<SignInContent />);
    await settle(result);
    expect(mockFetchUrl).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([
    { state: 'waiting', needsTap: false },
    { state: 'awaiting the Safari second tap', needsTap: true },
  ])('locks Bitkit, Passport and QR without showing Click to reload while passkey is $state', ({ needsTap }) => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    passkeyMocks.isPending = true;
    passkeyMocks.needsTap = needsTap;
    passportMocks.eligibility = 'enabled';
    // Starting passkey cancels useAuthUrl's active flow, which flips url="" and isExpired=true.
    vi.mocked(useMobileAuth).mockReturnValue({
      ...useMobileAuth(),
      url: '',
      isLoading: false,
      isExpired: true,
    });

    render(<SignInContent />);

    const bitkitButton = screen.getByRole('button', { name: 'Continue with Bitkit' });
    expect(bitkitButton).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Click to reload' })).not.toBeInTheDocument();

    fireEvent.click(bitkitButton);
    expect(mockOnAuthorizeBitkitClick).not.toHaveBeenCalled();
    expect(mockFetchUrl).not.toHaveBeenCalled();

    const passportButtons = screen.getAllByTestId('continue-with-google');
    expect(passportButtons).toHaveLength(2);
    for (const button of passportButtons) {
      expect(button).toBeDisabled();
      fireEvent.click(button);
    }
    expect(passportMocks.startPassportAuth).not.toHaveBeenCalled();

    expect(screen.getByRole('button', { name: 'Reload sign-in QR code' })).toBeDisabled();

    const ringButton = screen.getByTestId('passkey-ring-button');
    if (needsTap) {
      expect(ringButton).toBeEnabled();
      expect(ringButton).toHaveTextContent('Tap to open passkeys');
    } else {
      expect(ringButton).toBeDisabled();
      expect(ringButton).toHaveTextContent('Waiting for Pubky Ring...');
    }
  });

  it('does not show the hint toast when regenerating the Ring URL fails', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    mockFetchUrl.mockResolvedValue(false);
    render(<SignInContent />);

    await settle('passkey-failed');

    expect(mockFetchUrl).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
  });

  it('does not show the hint toast if the screen unmounts while regenerating the Ring URL', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    let resolveFetch!: (ready: boolean) => void;
    mockFetchUrl.mockReturnValue(
      new Promise<boolean>((resolve) => {
        resolveFetch = resolve;
      }),
    );

    const { unmount } = render(<SignInContent />);
    await settle('passkey-failed');
    expect(mockFetchUrl).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();

    unmount();
    await act(async () => {
      resolveFetch(true);
    });

    expect(toast).not.toHaveBeenCalled();
  });

  it('still regenerates and waits for a ready URL when passkey settles during initial loading', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    let resolveFetch!: (ready: boolean) => void;
    mockFetchUrl.mockReturnValue(
      new Promise<boolean>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    vi.mocked(useMobileAuth).mockReturnValue({
      ...useMobileAuth(),
      url: '',
      isLoading: true,
      isExpired: false,
    });

    render(<SignInContent />);
    await settle('passkey-failed');

    expect(mockFetchUrl).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();

    await act(async () => {
      resolveFetch(true);
    });

    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('dismisses any prior hint toast on new passkey attempt, replacement hint, and unmount', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    const firstDismiss = vi.fn();
    const secondDismiss = vi.fn();
    vi.mocked(toast).mockReturnValueOnce({ dismiss: firstDismiss }).mockReturnValueOnce({ dismiss: secondDismiss });

    const { unmount } = render(<SignInContent />);
    await settle('passkey-failed');
    expect(firstDismiss).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('passkey-ring-button'));
    expect(firstDismiss).toHaveBeenCalledTimes(1);
    expect(passkeyMocks.startPasskeyAuth).toHaveBeenCalledTimes(1);

    await settle('passkey-failed');
    expect(secondDismiss).not.toHaveBeenCalled();

    unmount();
    expect(secondDismiss).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending hint toast if a new passkey attempt starts before regeneration resolves', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    let resolveFetch!: (ready: boolean) => void;
    mockFetchUrl.mockReturnValue(
      new Promise<boolean>((resolve) => {
        resolveFetch = resolve;
      }),
    );

    render(<SignInContent />);
    await settle('passkey-failed');

    fireEvent.click(screen.getByTestId('passkey-ring-button'));
    await act(async () => {
      resolveFetch(true);
    });

    expect(toast).not.toHaveBeenCalled();
  });

  it('dismisses the hint toast when the button reverts to deep link and is tapped', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    const dismiss = vi.fn();
    vi.mocked(toast).mockReturnValueOnce({ dismiss });

    const { rerender } = render(<SignInContent />);
    await settle('passkey-failed');
    expect(dismiss).not.toHaveBeenCalled();

    passkeyMocks.isReady = false;
    passkeyMocks.shouldRequestHintNow.mockReturnValue(true);
    rerender(<SignInContent />);

    fireEvent.click(screen.getByRole('button', { name: 'Continue with Pubky Ring' }));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(mockOnAuthorizeClick).toHaveBeenCalledTimes(1);
  });

  it('dismisses the persistent hint toast when Passport or Bitkit sign-in starts', async () => {
    passkeyMocks.isSupported = true;
    passkeyMocks.isReady = true;
    passportMocks.eligibility = 'enabled';
    const passportClickDismiss = vi.fn();
    const bitkitClickDismiss = vi.fn();
    const passportPendingDismiss = vi.fn();
    const bitkitOpeningDismiss = vi.fn();
    vi.mocked(toast)
      .mockReturnValueOnce({ dismiss: passportClickDismiss })
      .mockReturnValueOnce({ dismiss: bitkitClickDismiss })
      .mockReturnValueOnce({ dismiss: passportPendingDismiss })
      .mockReturnValueOnce({ dismiss: bitkitOpeningDismiss });

    const { rerender } = render(<SignInContent />);

    await settle('passkey-failed');
    fireEvent.click(screen.getAllByTestId('continue-with-google')[0]!);
    expect(passportClickDismiss).toHaveBeenCalledTimes(1);
    expect(passportMocks.startPassportAuth).toHaveBeenCalledTimes(1);

    await settle('passkey-failed');
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Bitkit' }));
    expect(bitkitClickDismiss).toHaveBeenCalledTimes(1);
    expect(mockOnAuthorizeBitkitClick).toHaveBeenCalledTimes(1);

    await settle('passkey-failed');
    passportMocks.isPending = true;
    rerender(<SignInContent />);
    expect(passportPendingDismiss).toHaveBeenCalledTimes(1);

    passportMocks.isPending = false;
    rerender(<SignInContent />);

    await settle('passkey-failed');
    vi.mocked(useMobileAuth).mockReturnValue({ ...useMobileAuth(), isOpeningBitkit: true });
    rerender(<SignInContent />);
    expect(bitkitOpeningDismiss).toHaveBeenCalledTimes(1);
    expect(passkeyMocks.resetPasskeyReady).not.toHaveBeenCalled();
  });

  it.each(['passport', 'bitkit'] as const)(
    'cancels a pending hint toast if %s sign-in starts before regeneration resolves',
    async (method) => {
      passkeyMocks.isSupported = true;
      passkeyMocks.isReady = true;
      passportMocks.eligibility = 'enabled';
      let resolveFetch!: (ready: boolean) => void;
      mockFetchUrl.mockReturnValue(
        new Promise<boolean>((resolve) => {
          resolveFetch = resolve;
        }),
      );

      render(<SignInContent />);
      await settle('passkey-failed');

      if (method === 'passport') {
        fireEvent.click(screen.getAllByTestId('continue-with-google')[0]!);
      } else {
        fireEvent.click(screen.getByRole('button', { name: 'Continue with Bitkit' }));
      }

      await act(async () => {
        resolveFetch(true);
      });

      expect(toast).not.toHaveBeenCalled();
    },
  );

  it.each(['passport', 'passkey'] as const)(
    'ignores the fallback toast Open action while %s sign-in is pending',
    async (pendingMethod) => {
      passkeyMocks.isSupported = true;
      passkeyMocks.isReady = true;
      passportMocks.eligibility = 'enabled';
      const dismiss = vi.fn();
      vi.mocked(toast).mockReturnValueOnce({ dismiss });

      const { rerender } = render(<SignInContent />);
      await settle('passkey-failed');
      const [{ action }] = vi.mocked(toast).mock.calls[0];

      if (pendingMethod === 'passport') {
        passportMocks.isPending = true;
      } else {
        passkeyMocks.isPending = true;
      }
      rerender(<SignInContent />);

      action?.onClick();
      expect(passkeyMocks.resetPasskeyReady).not.toHaveBeenCalled();
      expect(mockOnAuthorizeClick).not.toHaveBeenCalled();
    },
  );
});
describe('SignInContent - Passport enabled', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockSignInState();
    resetMobileAuthMock();
    resetPassportMocks();
    passportMocks.eligibility = 'enabled';
  });

  it('renders the desktop method cards and the compact mobile Passport card', () => {
    render(<SignInContent />);

    // The Container mock drops test ids; the Passport mock identifies each layout.
    expect(screen.getByTestId('sign-in-ring-card')).toBeInTheDocument();
    expect(screen.getByTestId('passport-method-card')).toBeInTheDocument();
    expect(screen.getByTestId('passport-method-section')).toBeInTheDocument();
    expect(screen.queryByTestId('sign-in-qr-card')).not.toBeInTheDocument();
    expect(screen.getAllByText('Choose your preferred method to sign in.')).toHaveLength(2);
    expect(screen.getAllByText('Sovereign & Secure')).toHaveLength(2);
  });

  it('starts Passport from the provider button', () => {
    render(<SignInContent />);

    fireEvent.click(screen.getAllByTestId('continue-with-google')[0]!);
    expect(passportMocks.startPassportAuth).toHaveBeenCalledTimes(1);
  });

  it('disables Ring actions while a Passport attempt is pending', () => {
    passportMocks.isPending = true;
    render(<SignInContent />);

    expect(screen.getByRole('button', { name: 'Copy authentication link' })).toBeDisabled();
    expect(screen.getByText('Continue with Pubky Ring').closest('button')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Continue with Bitkit' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Bitkit' }));
    expect(mockOnAuthorizeBitkitClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Copy authentication link' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy authentication link' }));
    expect(mockCopyAuthUrl).not.toHaveBeenCalled();
    expect(mockFetchUrl).not.toHaveBeenCalled();
  });

  it('regenerates the Ring request exactly once when a Passport attempt fails', () => {
    render(<SignInContent />);

    act(() => {
      passportMocks.lastOptions?.onAttemptSettled?.({ attemptId: 'attempt-1', result: 'failed' });
      passportMocks.lastOptions?.onAttemptSettled?.({ attemptId: 'attempt-1', result: 'failed' });
    });

    expect(mockFetchUrl).toHaveBeenCalledTimes(1);

    act(() => {
      passportMocks.lastOptions?.onAttemptSettled?.({ attemptId: 'attempt-2', result: 'failed' });
    });
    expect(mockFetchUrl).toHaveBeenCalledTimes(2);
  });

  it('does not start a Ring flow when a Passport attempt is superseded by another sign-in', () => {
    render(<SignInContent />);

    act(() => {
      // A recovery-phrase restore completed while the popup was open: that session is bootstrapping,
      // and a Ring regeneration would run clearDatabase() underneath it.
      passportMocks.lastOptions?.onAttemptSettled?.({ attemptId: 'attempt-1', result: 'superseded' });
    });

    expect(mockFetchUrl).not.toHaveBeenCalled();
  });

  it('does not start a Ring flow when the Passport popup was blocked', () => {
    render(<SignInContent />);

    act(() => {
      passportMocks.lastOptions?.onAttemptSettled?.({ attemptId: 'attempt-1', result: 'popup-blocked' });
    });

    expect(mockFetchUrl).not.toHaveBeenCalled();
  });

  it('does not start a Ring flow when a Passport attempt ends with a session, even after the store reset', () => {
    render(<SignInContent />);

    act(() => {
      // initializeAuthenticatedSession resets the sign-in store mid-flight; that must not be read as a failure.
      resetMockSignInState();
      passportMocks.lastOptions?.onAttemptSettled?.({ attemptId: 'attempt-1', result: 'session' });
    });

    expect(mockFetchUrl).not.toHaveBeenCalled();
  });

  it('does not stack a Ring refetch while one is already loading', () => {
    vi.mocked(useMobileAuth).mockReturnValue({
      url: '',
      isLoading: true,
      isExpired: false,
      fetchUrl: mockFetchUrl,
      copyAuthUrl: mockCopyAuthUrl,
      isOpeningRing: false,
      isOpeningBitkit: false,
      onAuthorizeBitkitClick: mockOnAuthorizeBitkitClick,
      onAuthorizeClick: mockOnAuthorizeClick,
    });
    render(<SignInContent />);

    act(() => {
      passportMocks.lastOptions?.onAttemptSettled?.({ attemptId: 'attempt-1', result: 'failed' });
    });

    expect(mockFetchUrl).not.toHaveBeenCalled();
  });
});

describe('SignInContent - Progress View', () => {
  const clipboardMock = { writeText: vi.fn().mockResolvedValue(undefined) };

  beforeAll(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: clipboardMock,
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    resetMockSignInState();
    resetMobileAuthMock();
  });

  it('renders progress view when authUrlResolved is true', async () => {
    mockSignInState.authUrlResolved = true;

    await act(async () => {
      render(<SignInContent />);
    });

    expect(screen.getByText('Signing in.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue with Bitkit' })).not.toBeInTheDocument();
    expect(screen.getByText('Please wait while your Pubky experience loads.')).toBeInTheDocument();

    // Should show all 4 step labels
    expect(screen.getByText('Verifying account')).toBeInTheDocument();
    expect(screen.getByText('Loading your data')).toBeInTheDocument();
    expect(screen.getByText('Building your feed')).toBeInTheDocument();
    expect(screen.getByText('Syncing settings')).toBeInTheDocument();
  });

  it('shows first step as running and remaining as pending when none completed', async () => {
    mockSignInState.authUrlResolved = true;

    await act(async () => {
      render(<SignInContent />);
    });

    const verifyingLabel = screen.getByText('Verifying account');
    const loadingLabel = screen.getByText('Loading your data');
    const buildingLabel = screen.getByText('Building your feed');
    const syncingLabel = screen.getByText('Syncing settings');

    // First step: running (spinner icon + text-foreground)
    expect(verifyingLabel.className).toContain('text-foreground');
    expect(verifyingLabel.closest('div')?.querySelector('.lucide-loader-circle')).toBeInTheDocument();

    // Remaining steps: pending (circle icon + text-muted-foreground)
    expect(loadingLabel.className).toContain('text-muted-foreground');
    expect(loadingLabel.closest('div')?.querySelector('.lucide-circle')).toBeInTheDocument();

    expect(buildingLabel.className).toContain('text-muted-foreground');
    expect(syncingLabel.className).toContain('text-muted-foreground');
  });

  it('shows completed steps with check icon and currently running step with spinner', async () => {
    mockSignInState.authUrlResolved = true;
    mockSignInState.profileChecked = true;
    mockSignInState.bootstrapFetched = true;

    await act(async () => {
      render(<SignInContent />);
    });

    const verifyingLabel = screen.getByText('Verifying account');
    const loadingLabel = screen.getByText('Loading your data');
    const buildingLabel = screen.getByText('Building your feed');
    const syncingLabel = screen.getByText('Syncing settings');

    // First two steps: completed (check icon + font-bold)
    expect(verifyingLabel.className).toContain('font-bold');
    expect(verifyingLabel.closest('div')?.querySelector('.lucide-circle-check-big')).toBeInTheDocument();

    expect(loadingLabel.className).toContain('font-bold');
    expect(loadingLabel.closest('div')?.querySelector('.lucide-circle-check-big')).toBeInTheDocument();

    // Third step: running (spinner)
    expect(buildingLabel.className).toContain('text-foreground');
    expect(buildingLabel.className).not.toContain('font-bold');
    expect(buildingLabel.closest('div')?.querySelector('.lucide-loader-circle')).toBeInTheDocument();

    // Fourth step: pending
    expect(syncingLabel.className).toContain('text-muted-foreground');
    expect(syncingLabel.closest('div')?.querySelector('.lucide-circle')).toBeInTheDocument();
  });

  it('does not render QR code or mobile button when showing progress', async () => {
    mockSignInState.authUrlResolved = true;

    await act(async () => {
      render(<SignInContent />);
    });

    // Should not have the authorize button
    expect(screen.queryByText('Continue with Pubky Ring')).not.toBeInTheDocument();

    // Should not have the desktop/mobile specific containers
    const containers = screen.getAllByTestId('container');
    const desktopContainer = containers.find((c) => c.className.includes('hidden md:flex'));
    const mobileContainer = containers.find((c) => c.className.includes('md:hidden'));
    expect(desktopContainer).toBeUndefined();
    expect(mobileContainer).toBeUndefined();
  });
});

describe('SignInFooter', () => {
  beforeEach(() => {
    resetMockSignInState();
  });

  it('renders footer with recovery message', () => {
    render(<SignInFooter />);

    expect(screen.getByTestId('footer-links')).toHaveTextContent(
      'Have a recovery phrase or encrypted file? Import it into Pubky Ring to sign in securely.',
    );
  });

  it('renders Pubky Ring link', () => {
    render(<SignInFooter />);

    const link = screen.getByRole('link', { name: /Pubky Ring/i });

    expect(link).toHaveAttribute('href', 'https://pubkyring.app/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveTextContent('Pubky Ring');
  });

  it('does not render in progress view', () => {
    mockSignInState.authUrlResolved = true;

    render(<SignInFooter />);

    expect(screen.queryByTestId('footer-links')).not.toBeInTheDocument();
  });
});

describe('SignInContent - Passport eligibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockSignInState();
    resetMobileAuthMock();
  });

  it('does not render Passport while eligibility is pending or disabled', () => {
    passportMocks.eligibility = 'pending';
    const { unmount } = render(<SignInContent />);
    expect(screen.queryByTestId('passport-method-card')).not.toBeInTheDocument();
    expect(screen.queryByTestId('passport-method-section')).not.toBeInTheDocument();
    expect(screen.getByTestId('sign-in-qr-card')).toBeInTheDocument();
    unmount();

    passportMocks.eligibility = 'disabled';
    render(<SignInContent />);
    expect(screen.queryByTestId('passport-method-card')).not.toBeInTheDocument();
  });
});
