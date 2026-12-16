import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const setUa = (ua: string) => Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });

describe('Install SYNC button', () => {
  beforeEach(() => {
    vi.resetModules();
    setUa('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0');
  });

  it('stays hidden where the browser offers no install', async () => {
    const { default: InstallSyncButton } = await import('@/components/InstallSyncButton');
    render(<InstallSyncButton />);
    expect(screen.queryByText('Install SYNC')).not.toBeInTheDocument();
  });

  it("opens Chrome's install prompt when the browser offers one", async () => {
    const install = await import('@/lib/install');
    install.captureInstallPrompt();
    const { default: InstallSyncButton } = await import('@/components/InstallSyncButton');
    render(<InstallSyncButton intro="Open SYNC like an app" wrapperClassName="x" />);
    const prompt = vi.fn(() => Promise.resolve());
    const e = Object.assign(new Event('beforeinstallprompt'), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    });
    await act(async () => { window.dispatchEvent(e); });
    expect(screen.getByText('Open SYNC like an app')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByText('Install SYNC')); });
    expect(prompt).toHaveBeenCalled();
    // Installed: the button goes away.
    expect(screen.queryByText('Install SYNC')).not.toBeInTheDocument();
  });

  it('shows the Home Screen steps on iPhone', async () => {
    setUa('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1');
    const { default: InstallSyncButton } = await import('@/components/InstallSyncButton');
    render(<InstallSyncButton />);
    fireEvent.click(screen.getByText('Install SYNC'));
    expect(screen.getByText('Add SYNC to your Home Screen')).toBeInTheDocument();
    expect(screen.getByText(/choose Add to Home Screen/)).toBeInTheDocument();
  });
});
