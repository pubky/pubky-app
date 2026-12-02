import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ElementType } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { APP_ROUTES, LEGAL_ROUTES, ONBOARDING_ROUTES } from '@/app/routes';
import { useAuthStore } from '@/stores/auth/auth.store';
import { LANDING_NEXT_SECTION_ID } from '@/templates/Public/Landing/Landing.constants';
import { HomeActions, HomeBrandFooter, HomeFooter, HomePageHeading, HomeSectionTitle } from './Home';

// Mock Next.js router
const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

// Join entry: fair-access step unless Pubky Passport is enabled on this page.
const mockJoinRoute = vi.hoisted(() => ({ value: '/onboarding/human' }));
vi.mock('@/hooks/useJoinRoute/useJoinRoute', () => ({
  useJoinRoute: () => mockJoinRoute.value,
}));

// Pubky Passport hooks: disabled by default, tests opt in.
const passportMocks = vi.hoisted(() => ({
  eligibility: 'disabled' as 'pending' | 'enabled' | 'disabled',
  isPending: false,
  startPassportAuth: vi.fn(),
}));
vi.mock('@/hooks/usePassportEligibility/usePassportEligibility', () => ({
  usePassportEligibility: () => passportMocks.eligibility,
}));
vi.mock('@/hooks/usePassportAuth/usePassportAuth', () => ({
  usePassportAuth: () => ({ startPassportAuth: passportMocks.startPassportAuth, isPending: passportMocks.isPending }),
}));

// Mock molecules
vi.mock('@/molecules/ActionButtons/ActionButtons', () => {
  return {
    ActionButtons: ({
      onCreateAccount,
      onExplore,
      onLearn,
      onContinueWithGoogle,
      isContinueWithGooglePending,
    }: {
      onCreateAccount: () => void;
      onExplore?: () => void;
      onLearn?: () => void;
      onContinueWithGoogle?: () => void;
      isContinueWithGooglePending?: boolean;
    }) => (
      <div data-testid="action-buttons">
        <button data-testid="learn-button" onClick={onLearn}>
          Learn
        </button>
        <button data-testid="create-account-button" onClick={onCreateAccount}>
          Create Account
        </button>
        <button data-testid="explore-button" onClick={onExplore}>
          Explore
        </button>
        {onContinueWithGoogle && (
          <button
            data-testid="continue-with-google-button"
            onClick={onContinueWithGoogle}
            disabled={isContinueWithGooglePending}
          >
            Continue with Google
          </button>
        )}
      </div>
    ),
  };
});

// Mock organisms
vi.mock('@/organisms/DialogAge/DialogAge', () => {
  return {
    DialogAge: () => <span data-testid="dialog-age">over 18 years old</span>,
  };
});

// Mock config
vi.mock('@/config/externalLinks', () => ({
  getPubkyProtocolLink: () => 'https://pubky.example/protocol',
  getGithubLink: () => 'https://github.com/pubky',
  getTwitterGetpubkyLink: () => 'https://x.com/getpubky',
  getTelegramLink: () => 'https://t.me/pubkychat',
}));

// Passport origin: configured by default, tests opt out.
const networkMocks = vi.hoisted(() => ({
  passportUrl: 'https://passport.example.com' as string | undefined,
  apple: false,
}));
vi.mock('@/config/network', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/network')>()),
  getPassportUrl: () => networkMocks.passportUrl,
  isPassportAppleEnabled: () => networkMocks.apple,
}));

// Social links moved from the landing navbar into the hero footer (design 41492-354461).
vi.mock('../Header/HeaderPublicContent', () => ({
  HeaderSocialLinks: ({ className }: { className?: string }) => (
    <div data-testid="header-social-links" className={className}>
      Social Links
    </div>
  ),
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

vi.mock('@/atoms/FooterLinks/FooterLinks', () => {
  return {
    FooterLinks: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div data-testid="footer-links" className={className}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/atoms/Heading/Heading', () => {
  return {
    Heading: ({ children, level, size }: { children: React.ReactNode; level: number; size?: string }) => (
      <div data-testid={`heading-${level}`} data-size={size}>
        {children}
      </div>
    ),
  };
});

vi.mock('@/atoms/Image/Image', () => {
  return {
    Image: ({ src, alt, width, height }: { src: string; alt: string; width?: number; height?: number }) => (
      <img data-testid="image" src={src} alt={alt} width={width} height={height} />
    ),
  };
});

vi.mock('@/atoms/Link/Link', () => {
  return {
    Link: ({
      children,
      href,
      target,
      className,
    }: {
      children: React.ReactNode;
      href: string;
      target?: string;
      className?: string;
    }) => (
      <a data-testid="link" href={href} target={target} className={className}>
        {children}
      </a>
    ),
  };
});

vi.mock('@/atoms/Typography/Typography', () => {
  return {
    Typography: ({
      children,
      as,
      size,
      className,
    }: {
      children: React.ReactNode;
      as?: ElementType;
      size?: string;
      className?: string;
    }) => {
      const Tag = (as ?? 'p') as ElementType;
      return (
        <Tag data-testid="typography" data-size={size} className={className}>
          {children}
        </Tag>
      );
    },
  };
});

describe('HomeActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ hasHydrated: true });
  });

  it('renders action buttons', () => {
    render(<HomeActions />);

    expect(screen.getByTestId('action-buttons')).toBeInTheDocument();
    expect(screen.getByTestId('learn-button')).toBeInTheDocument();
    expect(screen.getByTestId('create-account-button')).toBeInTheDocument();
    expect(screen.getByTestId('explore-button')).toBeInTheDocument();
  });

  it('handles learn button click', () => {
    const scrollIntoView = vi.fn();
    const targetSection = document.createElement('section');
    targetSection.id = LANDING_NEXT_SECTION_ID;
    targetSection.scrollIntoView = scrollIntoView;
    document.body.appendChild(targetSection);

    render(<HomeActions />);

    const learnButton = screen.getByTestId('learn-button');
    fireEvent.click(learnButton);

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth' });
    targetSection.remove();
  });

  it('handles create account button click', () => {
    render(<HomeActions />);

    const createAccountButton = screen.getByTestId('create-account-button');
    fireEvent.click(createAccountButton);

    expect(mockPush).toHaveBeenCalledWith(ONBOARDING_ROUTES.HUMAN);
  });

  it('routes Join now to the Join step when Passport is enabled', () => {
    mockJoinRoute.value = ONBOARDING_ROUTES.JOIN;
    render(<HomeActions />);

    fireEvent.click(screen.getByTestId('create-account-button'));

    expect(mockPush).toHaveBeenCalledWith(ONBOARDING_ROUTES.JOIN);
    mockJoinRoute.value = ONBOARDING_ROUTES.HUMAN;
  });

  it('hides Continue with Google while Passport eligibility is pending or disabled', () => {
    passportMocks.eligibility = 'pending';
    const { unmount } = render(<HomeActions />);
    expect(screen.queryByTestId('continue-with-google-button')).not.toBeInTheDocument();
    unmount();

    passportMocks.eligibility = 'disabled';
    render(<HomeActions />);
    expect(screen.queryByTestId('continue-with-google-button')).not.toBeInTheDocument();
  });

  it('keeps the landing usable and offers Passport once the saved auth generation has hydrated', () => {
    passportMocks.eligibility = 'enabled';
    useAuthStore.setState({ hasHydrated: false, generation: '' });
    render(<HomeActions />);

    expect(screen.queryByTestId('continue-with-google-button')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('create-account-button'));
    expect(mockPush).toHaveBeenCalledWith(ONBOARDING_ROUTES.HUMAN);

    act(() => useAuthStore.setState({ generation: 'legacy', hasHydrated: true }));
    fireEvent.click(screen.getByTestId('continue-with-google-button'));

    expect(passportMocks.startPassportAuth).toHaveBeenCalledTimes(1);
    passportMocks.eligibility = 'disabled';
  });

  it('disables Continue with Google while an attempt is pending', () => {
    passportMocks.eligibility = 'enabled';
    passportMocks.isPending = true;
    render(<HomeActions />);

    expect(screen.getByTestId('continue-with-google-button')).toBeDisabled();
    passportMocks.eligibility = 'disabled';
    passportMocks.isPending = false;
  });

  it('handles explore button click', () => {
    render(<HomeActions />);

    const exploreButton = screen.getByTestId('explore-button');
    fireEvent.click(exploreButton);

    expect(mockPush).toHaveBeenCalledWith(APP_ROUTES.HOME);
  });
});

describe('HomeFooter', () => {
  beforeEach(() => {
    networkMocks.passportUrl = 'https://passport.example.com';
    networkMocks.apple = false;
  });

  it('renders copyright', () => {
    render(<HomeFooter />);

    expect(screen.getByText(/Synonym Software, S\.A\. de C\.V\./)).toBeInTheDocument();
  });

  it('links the Terms of Service and Privacy Policy to their pages in the same tab', () => {
    render(<HomeFooter />);

    const [terms] = screen.getAllByRole('link', { name: 'Terms of Service' });
    expect(terms).toHaveAttribute('href', LEGAL_ROUTES.TERMS_OF_USE);
    expect(terms).not.toHaveAttribute('target');
    const [privacy] = screen.getAllByRole('link', { name: 'Privacy Policy' });
    expect(privacy).toHaveAttribute('href', LEGAL_ROUTES.PRIVACY_POLICY);
    expect(privacy).not.toHaveAttribute('target');
    expect(screen.getByTestId('dialog-age')).toBeInTheDocument();
  });

  it('links the Pubky Passport Terms of Service and Privacy Policy on the Passport origin', () => {
    render(<HomeFooter />);

    expect(screen.getByTestId('footer-links')).toHaveTextContent(
      'By using Google sign-in, you agree to the Pubky Passport Terms of Service and Privacy Policy. Pubky is powered by',
    );
    const terms = screen.getAllByRole('link', { name: 'Terms of Service' })[1];
    expect(terms).toHaveAttribute('href', 'https://passport.example.com/terms-of-service');
    expect(terms).toHaveAttribute('target', '_blank');
    const privacy = screen.getAllByRole('link', { name: 'Privacy Policy' })[1];
    expect(privacy).toHaveAttribute('href', 'https://passport.example.com/privacy-policy');
    expect(privacy).toHaveAttribute('target', '_blank');
  });

  it('leaves out the Pubky Passport sentence when Apple sign-in is on (Passport shows its own terms)', () => {
    networkMocks.apple = true;
    render(<HomeFooter />);

    expect(screen.queryByText(/Pubky Passport/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Terms of Service' })).toHaveLength(1);
  });

  it('leaves out the Pubky Passport sentence when no Passport is configured', () => {
    networkMocks.passportUrl = undefined;
    render(<HomeFooter />);

    expect(screen.queryByText(/Pubky Passport/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Terms of Service' })).toHaveLength(1);
  });

  it.each([
    ['a non-http(s) scheme', 'ftp://passport.example.com'],
    ['an opaque URL the page paths cannot resolve against', 'mailto:passport@example.com'],
  ])('leaves out the Pubky Passport sentence for %s', (_case, passportUrl) => {
    networkMocks.passportUrl = passportUrl;
    render(<HomeFooter />);

    expect(screen.queryByText(/Pubky Passport/)).not.toBeInTheDocument();
    expect(screen.getByText(/Synonym Software, S\.A\. de C\.V\./)).toBeInTheDocument();
  });

  it('renders the Pubky Protocol link inside the legal line', () => {
    render(<HomeFooter />);

    const link = screen.getByRole('link', { name: 'Pubky Protocol' });
    expect(link).toHaveAttribute('href', 'https://pubky.example/protocol');
    expect(link).toHaveClass('font-semibold');
    expect(link.closest('[data-testid="footer-links"]')).toBeInTheDocument();
    expect(screen.getByTestId('footer-links')).toHaveClass('[&_a]:no-underline');
  });

  it('renders Synonym and Tether branding below the agreement text', () => {
    render(<HomeFooter />);

    expect(screen.getByAltText('Synonym')).toBeInTheDocument();
    expect(screen.getByAltText('a tether. company')).toBeInTheDocument();
  });

  it('renders the social links beside the brand endorsement', () => {
    render(<HomeFooter />);

    expect(screen.getByTestId('header-social-links')).toBeInTheDocument();
  });
});

describe('HomeBrandFooter', () => {
  it('renders Synonym and Tether branding images', () => {
    render(<HomeBrandFooter />);

    expect(screen.getByAltText('Synonym')).toBeInTheDocument();
    expect(screen.getByAltText('a tether. company')).toBeInTheDocument();
  });

  it('renders Synonym and Tether links', () => {
    render(<HomeBrandFooter />);

    const synonymLink = screen.getByAltText('Synonym').closest('a');
    expect(synonymLink).toHaveAttribute('href', 'https://synonym.to');

    const tetherLink = screen.getByAltText('a tether. company').closest('a');
    expect(tetherLink).toHaveAttribute('href', 'https://tether.io/');
  });
});

describe('HomeSectionTitle', () => {
  it('renders section title with typography', () => {
    render(<HomeSectionTitle />);

    expect(screen.getByTestId('container')).toBeInTheDocument();
    expect(screen.getByTestId('typography')).toBeInTheDocument();
  });
});

describe('HomePageHeading', () => {
  it('renders heading with correct text', () => {
    render(<HomePageHeading />);

    expect(screen.getByTestId('heading-1')).toBeInTheDocument();
  });
});
