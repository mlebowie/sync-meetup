import { useState, useSyncExternalStore } from 'react';
import { Share, SquarePlus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { installWay, promptInstall, subscribeInstall } from '@/lib/install';
import { secondaryCta } from '@/lib/ctaStyles';
import OpenInBrowserButton, { browserName } from './OpenInBrowserButton';

interface Props {
  className?: string;
  label?: string;
  /** A line shown above the button, only when the button shows. */
  intro?: string;
  /** Wraps the intro and button (for the profile's centred block). */
  wrapperClassName?: string;
}

/**
 * "Install SYNC": Chrome's own install prompt where the browser offers one, the Home Screen steps
 * on iPhone and iPad, and nothing once SYNC is installed or where it can't be.
 */
const InstallSyncButton = ({ className, label = 'Install SYNC', intro, wrapperClassName }: Props) => {
  const way = useSyncExternalStore(subscribeInstall, installWay, () => 'none' as const);
  const [stepsOpen, setStepsOpen] = useState(false);

  if (way === 'installed' || way === 'none') return null;

  const onClick = () => {
    if (way === 'prompt') void promptInstall();
    else setStepsOpen(true);
  };

  const button = (
    <button type="button" onClick={onClick} className={className}>
      {label}
    </button>
  );

  return (
    <>
      {intro || wrapperClassName ? (
        <div className={wrapperClassName}>
          {intro && <p className="text-sm text-muted-foreground">{intro}</p>}
          {button}
        </div>
      ) : (
        button
      )}
      <Dialog open={stepsOpen && way === 'in-app'} onOpenChange={setStepsOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Open SYNC in {browserName()}</DialogTitle>
            <DialogDescription>
              You're in another app's browser, which can't add SYNC to your Home Screen or show notifications.
              Open SYNC in {browserName()}, sign in there, then install it.
            </DialogDescription>
          </DialogHeader>
          <OpenInBrowserButton className={`${secondaryCta} mt-1 inline-flex items-center gap-2`} />
          <p className="text-center text-xs text-muted-foreground">
            Or tap ⋯ in the top corner and choose Open in external browser.
          </p>
        </DialogContent>
      </Dialog>
      <Dialog open={stepsOpen && way !== 'in-app'} onOpenChange={setStepsOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add SYNC to your Home Screen</DialogTitle>
            <DialogDescription>It opens like an app, and on iPhone it's how you get notifications from SYNC.</DialogDescription>
          </DialogHeader>
          <ol className="space-y-4 pt-2 text-sm text-foreground">
            <li className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary">
                <Share className="h-4 w-4" aria-hidden />
              </span>
              <span className="pt-1.5">Tap the Share button in your browser's toolbar.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary">
                <SquarePlus className="h-4 w-4" aria-hidden />
              </span>
              <span className="pt-1.5">Scroll down and choose Add to Home Screen, then Add.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold">3</span>
              <span className="pt-1.5">Open SYNC from your Home Screen.</span>
            </li>
          </ol>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default InstallSyncButton;
