export interface ContinueWithPassportProps {
  /** Starts a Passport attempt. Must run synchronously from the click so the popup is not blocked. */
  onContinue: () => void;
  /** True while a Passport attempt is in flight (authorization or session initialization). */
  isPending: boolean;
  /** Locks the button while another sign-in method (such as passkey) owns the active auth flow. */
  disabled?: boolean;
  className?: string;
}
