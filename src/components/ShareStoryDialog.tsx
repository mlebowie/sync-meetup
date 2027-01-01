import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { Event } from '@/types/event';
import { eventLink } from '@/lib/shareEvent';
import { makeStoryPicture } from '@/lib/storyPicture';

interface Props {
  event: Event;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * How the picture gets to Instagram: through the share menu on phones, as a saved file on computers, and by
 * pressing and holding it in browsers that can do neither, such as the one inside Instagram.
 */
type Way = 'share' | 'save' | 'hold';
const wayFor = (file?: File): Way => {
  if (!window.matchMedia('(pointer: coarse)').matches) return 'save';
  return !file || navigator.canShare?.({ files: [file] }) ? 'share' : 'hold';
};

const WORDS: Record<Way, { help: string; button: string }> = {
  share: {
    help: 'Choose Instagram, then Story. Your event link is copied too: add a link sticker and paste it in.',
    button: 'Share picture',
  },
  save: {
    help: 'Save the picture and add it to your story. Your event link is copied too: add a link sticker and paste it in.',
    button: 'Save picture',
  },
  hold: {
    help: 'Press and hold the picture to save it, then add it to your story with a link sticker.',
    button: 'Copy event link',
  },
};

/** "Share to story": shows the event's story picture, then hands it to Instagram with the event's link copied. */
const ShareStoryDialog = ({ event, open, onOpenChange }: Props) => {
  const { toast } = useToast();
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Made before the button is tapped: phones only open the share menu straight after a tap.
  useEffect(() => {
    if (!open) return;
    let closed = false;
    let url = '';
    setPicture(null);
    setFailed(false);
    makeStoryPicture(event).then(
      file => {
        if (closed) return;
        url = URL.createObjectURL(file);
        setPicture({ file, url });
      },
      () => !closed && setFailed(true),
    );
    return () => {
      closed = true;
      if (url) URL.revokeObjectURL(url);
    };
    // The feed rebuilds its events now and then; the same event doesn't need a new picture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, event.id, attempt]);

  const way = wayFor(picture?.file);

  const send = async () => {
    if (!picture) return;
    // Not awaited before sharing, or the phone no longer counts it as part of the tap.
    const copied = (navigator.clipboard?.writeText(eventLink(event.id)) ?? Promise.reject()).then(() => true, () => false);
    if (way === 'share') {
      try {
        await navigator.share({ files: [picture.file] });
      } catch {
        return; // share menu closed
      }
    } else if (way === 'save') {
      const a = document.createElement('a');
      a.href = picture.url;
      a.download = picture.file.name;
      a.click();
    }
    toast(
      (await copied)
        ? { title: 'Event link copied', description: 'Paste it into a link sticker on your story.' }
        : { title: "Couldn't copy the event link", description: 'Copy it with the share arrow on the event instead.' },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100%-2rem)] max-w-sm flex-col items-center gap-4 overflow-y-auto rounded-2xl border-0 bg-event-card p-5 text-event-card-foreground supports-[height:100dvh]:max-h-[90dvh]">
        <DialogTitle className="text-lg font-light">Share to story</DialogTitle>
        <div className="flex aspect-[9/16] h-[50vh] max-h-[480px] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#2D0B16] text-event-card">
          {picture ? (
            <img src={picture.url} alt={`Story picture for ${event.title}`} className="h-full w-full object-cover" />
          ) : failed ? (
            <div className="p-4 text-center text-sm">
              <p role="alert">The picture couldn't be made. Check your connection.</p>
              <button type="button" onClick={() => setAttempt(n => n + 1)} className="mt-2 min-h-11 font-semibold underline underline-offset-2">
                Try again
              </button>
            </div>
          ) : (
            <Loader2 className="h-6 w-6 animate-spin" role="status" aria-label="Making your picture" />
          )}
        </div>
        <DialogDescription className="text-center text-sm text-sage-deep">
          {WORDS[way].help}
        </DialogDescription>
        <Button type="button" className="h-11 w-full shadow-none" disabled={!picture} onClick={() => void send()}>
          {WORDS[way].button}
        </Button>
      </DialogContent>
    </Dialog>
  );
};

export default ShareStoryDialog;
