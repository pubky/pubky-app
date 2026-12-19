import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INLINE_MEDIA_UPLOAD_REJECTION_NAME } from '@/hooks/useInlineMediaUpload/useInlineMediaUpload.types';
import { Logger } from '@/libs/logger/logger';
import { toast } from '@/molecules/Toaster/toast';
import { GlobalErrorHandlerProvider } from './GlobalErrorHandlerProvider';

vi.mock('@/libs/logger/logger', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/libs/logger/logger')>();
  return {
    ...actual,
    Logger: {
      ...actual.Logger,
      debug: vi.fn(),
      error: vi.fn(),
    },
  };
});

vi.mock('@/molecules/Toaster/toast');

describe('GlobalErrorHandlerProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders children', () => {
    const { getByText } = render(
      <GlobalErrorHandlerProvider>
        <div>child</div>
      </GlobalErrorHandlerProvider>,
    );

    expect(getByText('child')).toBeInTheDocument();
  });

  it('handles window error events', () => {
    render(
      <GlobalErrorHandlerProvider>
        <div>child</div>
      </GlobalErrorHandlerProvider>,
    );

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { error: new Error('boom'), message: 'boom' }));
    });

    expect(Logger.error).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ variant: 'error', description: 'boom' });
  });

  it('handles unhandledrejection events', () => {
    render(
      <GlobalErrorHandlerProvider>
        <div>child</div>
      </GlobalErrorHandlerProvider>,
    );

    act(() => {
      const event = new Event('unhandledrejection') as PromiseRejectionEvent;
      Object.defineProperty(event, 'reason', { value: new Error('promise failed') });
      window.dispatchEvent(event);
    });
    expect(Logger.error).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ variant: 'error', description: 'promise failed' });
  });

  const injectedMessages = [
    "undefined is not an object (evaluating 'window.ethereum.selectedAddress = undefined')",
    'undefined is not an object (evaluating \'window.ethereum.chainId = "0x1"\')',
    'undefined is not an object (evaluating \'window.ethereum.networkVersion = "1"\')',
    "undefined is not an object (evaluating 'window.webkit.messageHandlers.brave.postMessage')",
    'Java object is gone',
    'Java exception was raised during method invocation',
    'Failed to connect to MetaMask',
  ];

  it('skips the Facebook navigation bridge toast only when the throwing source matches', () => {
    render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);
    const message = 'Error invoking postMessage: Java bridge method invocation error';
    const filename = 'app://navigation_performance_logger_android';

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { error: new Error(message), filename }));
      window.dispatchEvent(new ErrorEvent('error', { message: `Uncaught Error: ${message}`, filename }));
    });
    expect(toast).not.toHaveBeenCalled();
    expect(Logger.error).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { error: new Error(message), filename: '/app.js' }));
      window.dispatchEvent(new ErrorEvent('error', { error: new Error('Another bridge error'), filename }));
    });
    expect(toast).toHaveBeenCalledWith({ variant: 'error', description: message });
    expect(toast).toHaveBeenCalledWith({ variant: 'error', description: 'Another bridge error' });
  });

  // The SDK chunk fails to evaluate without WebAssembly; `ErrorFallback` shows the notice for it.
  it.each(['WebAssembly is not defined', "Can't find variable: WebAssembly"])(
    'does not toast or log the missing-WebAssembly rejection the notice already explains: %s',
    (message) => {
      render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);

      act(() => {
        const event = new Event('unhandledrejection', { cancelable: true });
        Object.defineProperty(event, 'reason', { value: new ReferenceError(message) });
        window.dispatchEvent(event);
        window.dispatchEvent(new ErrorEvent('error', { error: new ReferenceError(message), message }));
      });

      expect(Logger.error).not.toHaveBeenCalled();
      expect(toast).not.toHaveBeenCalled();
    },
  );

  it('still toasts a WebAssembly failure the browser could have avoided', () => {
    render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);
    const message = 'WebAssembly.Compile is disallowed on the main thread, if the buffer size is larger than 4KB.';

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { error: new RangeError(message), message }));
    });

    expect(toast).toHaveBeenCalledWith({ variant: 'error', description: message });
  });

  it.each(injectedMessages)('does not toast or log known injected window errors: %s', (message) => {
    render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { error: new TypeError(message), message }));
      // Webviews can omit event.error; check the message-only event as well.
      window.dispatchEvent(new ErrorEvent('error', { message: `TypeError: ${message}` }));
    });

    expect(Logger.error).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it.each(injectedMessages)('does not toast or log known injected promise rejections: %s', (message) => {
    render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);

    act(() => {
      for (const reason of [new TypeError(message), message]) {
        const event = new Event('unhandledrejection', { cancelable: true });
        Object.defineProperty(event, 'reason', { value: reason });
        window.dispatchEvent(event);
        // The global reporting handlers still receive the original event.
        expect(event.defaultPrevented).toBe(false);
      }
    });

    expect(Logger.error).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([
    'Failed to fetch',
    'AbortError',
    'Loading chunk 123 failed',
    "undefined is not an object (evaluating 'window.app.currentUser = undefined')",
    "undefined is not an object (evaluating 'window.ethereum.selectedAddress')",
    'Wallet approval failed',
  ])('keeps feedback for app failures even without a source filename: %s', (message) => {
    render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { error: new Error(message), message, filename: '' }));
      const event = new Event('unhandledrejection');
      Object.defineProperty(event, 'reason', { value: new Error(message) });
      window.dispatchEvent(event);
    });

    expect(Logger.error).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledWith({ variant: 'error', description: message });
  });

  it.each([
    ['ResizeObserver loop completed with undelivered notifications.', 'https://pubky.app/home'],
    ['ResizeObserver loop limit exceeded', 'https://pubky.app/home'],
  ])('logs browser notices without an error object and never toasts them: %s', (message, filename) => {
    render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { message, filename }));
    });

    expect(Logger.debug).toHaveBeenCalledWith('[GlobalErrorHandlerProvider] browser notice', { message, filename });
    expect(Logger.error).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([
    ['a thrown error whose message reads like a browser notice', new Error('Script error.'), 'Script error.'],
    ['a message-only event that only contains a notice text', undefined, 'Uncaught Script error.'],
  ])('keeps feedback for %s', (_case, error, message) => {
    render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { error, message }));
    });

    expect(Logger.debug).not.toHaveBeenCalled();
    expect(Logger.error).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenCalledOnce();
  });

  it('keeps feedback for unknown errors from a third-party source URL', () => {
    render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);

    act(() => {
      window.dispatchEvent(
        new ErrorEvent('error', {
          error: new Error('SDK failed'),
          message: 'SDK failed',
          filename: 'https://cdn.example.com/sdk.js',
        }),
      );
    });

    expect(Logger.error).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenCalledWith({ variant: 'error', description: 'SDK failed' });
  });

  it.each([
    // WebKit hides the details of a script it does not attribute to the page.
    'Script error.',
    // Firefox iOS password autofill (`_getPasswordFields`) on pages whose inputs sit outside a <form> (#1794).
    "TypeError: null is not an object (evaluating 'e.elements')",
  ])('silences a known browser error without an error object or source location: %s', (message) => {
    render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { message, filename: '' }));
    });

    expect(Logger.error).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([
    { message: 'Uncaught Error: worker initialization failed', filename: '/worker.js', lineno: 12, colno: 7 },
    { message: 'Script error.', filename: '/worker.js', lineno: 0, colno: 0 },
    { message: 'Script error.', filename: '', lineno: 12, colno: 0 },
    { message: 'Script error.', filename: '', lineno: 0, colno: 7 },
    { message: 'Worker initialization failed', filename: '', lineno: 0, colno: 0 },
  ])('reports a message-only window error: $message ($filename, line $lineno, column $colno)', (details) => {
    render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { error: null, ...details }));
    });

    expect(Logger.error).toHaveBeenCalledWith('[GlobalErrorHandlerProvider] window.error', {
      error: details.message,
      filename: details.filename,
      line: details.lineno,
      column: details.colno,
    });
    expect(toast).toHaveBeenCalledWith({ variant: 'error', description: 'Unexpected error occurred.' });
  });

  it('still toasts a window error that carries an error object with the same message', () => {
    const message = "null is not an object (evaluating 'e.elements')";
    render(<GlobalErrorHandlerProvider>child</GlobalErrorHandlerProvider>);

    act(() => {
      window.dispatchEvent(
        new ErrorEvent('error', { error: new TypeError(message), message: `TypeError: ${message}` }),
      );
    });

    expect(Logger.error).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenCalledWith({ variant: 'error', description: message });
  });

  it('silences expected inline-image upload rejections (already toasted at the source)', () => {
    render(
      <GlobalErrorHandlerProvider>
        <div>child</div>
      </GlobalErrorHandlerProvider>,
    );

    act(() => {
      const event = new Event('unhandledrejection', { cancelable: true }) as PromiseRejectionEvent;
      const rejection = new Error('Inline image upload rejected: over the cap');
      rejection.name = INLINE_MEDIA_UPLOAD_REJECTION_NAME;
      Object.defineProperty(event, 'reason', { value: rejection });
      window.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });

    expect(Logger.error).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('throttles duplicate error toasts within the cooldown window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-02-27T10:00:00.000Z'));

    render(
      <GlobalErrorHandlerProvider>
        <div>child</div>
      </GlobalErrorHandlerProvider>,
    );

    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { error: new Error('boom'), message: 'boom' }));
      window.dispatchEvent(new ErrorEvent('error', { error: new Error('boom'), message: 'boom' }));
    });

    expect(Logger.error).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(3001);
      window.dispatchEvent(new ErrorEvent('error', { error: new Error('boom'), message: 'boom' }));
    });

    expect(toast).toHaveBeenCalledTimes(2);
  });
});
