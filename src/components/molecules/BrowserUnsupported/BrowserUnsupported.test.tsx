import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrowserUnsupported } from './BrowserUnsupported';

describe('BrowserUnsupported', () => {
  it('renders the title and what the reader can do next', () => {
    render(<BrowserUnsupported />);

    expect(screen.getByTestId('browser-unsupported')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: "This browser can't run Pubky App" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Pubky App needs WebAssembly, which this browser has turned off or doesn't support. Some in-app browsers and privacy modes turn it off. Open this page in another browser to continue.",
      ),
    ).toBeInTheDocument();
  });

  it('offers no retry: nothing on the page can turn WebAssembly back on', () => {
    render(<BrowserUnsupported />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
