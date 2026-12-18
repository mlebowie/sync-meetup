import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { isIos, openInBrowserUrl } from '@/lib/install';

/** The phone's own browser, by name. */
export const browserName = () => (isIos() ? 'Safari' : 'Chrome');

/**
 * For members inside Instagram's (or another app's) browser, which can't install SYNC or show
 * notifications: open this page in Safari or Chrome, or copy the link to paste there.
 */
const OpenInBrowserButton = ({ className, inline = false }: { className?: string; inline?: boolean }) => {
  const [copied, setCopied] = useState(false);
  const href = typeof window !== 'undefined' ? window.location.href : 'https://www.sync-meetup.app/';
  const open = openInBrowserUrl(href);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* the link is shown below the buttons too */
    }
  };

  return (
    <div className={inline ? 'flex flex-wrap items-center gap-3' : 'flex flex-col items-center gap-2'}>
      {open && (
        <a href={open} className={className}>
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          Open in {browserName()}
        </a>
      )}
      <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 min-h-9 text-sm font-medium text-muted-foreground hover:text-foreground">
        {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        {copied ? 'Link copied' : 'Copy link'}
      </button>
    </div>
  );
};

export default OpenInBrowserButton;
