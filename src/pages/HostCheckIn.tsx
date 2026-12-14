import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { useAdmin } from '@/hooks/useAdmin';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { primaryCta, secondaryLink } from '@/lib/ctaStyles';
import { cn } from '@/lib/utils';
import {
  CheckinEvent,
  checkedInNotifiedAt,
  checkinUrl,
  ensureCheckinCode,
  fetchCheckinEvent,
  formatDay,
  formatTime,
  notifyCheckedIn,
  notifyWindow,
  reviewMessage,
  refFromOrganizer,
  windowLabel,
} from '@/lib/checkin';

const REFRESH_MS = 30_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A6 card at 300 dpi (105 × 148 mm) with the QR code, ready to print. */
async function drawCard(ev: CheckinEvent, qrDataUrl: string): Promise<string> {
  const W = 1240;
  const H = 1748;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  try {
    await document.fonts.load('700 80px "Open Sauce One"');
  } catch {
    /* falls back to the system font */
  }

  ctx.fillStyle = '#FCFAF3';
  ctx.fillRect(0, 0, W, H);

  const wrap = (text: string, x: number, y: number, maxW: number, lineH: number) => {
    const words = text.split(' ');
    let line = '';
    let yy = y;
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width > maxW && line) {
        ctx.fillText(line, x, yy);
        line = w;
        yy += lineH;
      } else line = next;
    }
    ctx.fillText(line, x, yy);
    return yy;
  };

  ctx.textAlign = 'center';
  ctx.fillStyle = '#C1694F';
  ctx.font = '700 104px "Open Sauce One", system-ui, sans-serif';
  ctx.fillText('Scan to check in', W / 2, 200);

  ctx.fillStyle = '#586A66';
  ctx.font = '400 46px Inter, system-ui, sans-serif';
  const titleEnd = wrap(ev.title, W / 2, 290, W - 200, 60);

  // QR on a white card
  const qrSize = 820;
  const qrX = (W - qrSize) / 2;
  const qrY = titleEnd + 70;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(qrX - 40, qrY - 40, qrSize + 80, qrSize + 80, 48);
  ctx.fill();
  const img = new Image();
  img.src = qrDataUrl;
  await img.decode();
  ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

  ctx.fillStyle = '#6D6D6D';
  ctx.font = '400 44px Inter, system-ui, sans-serif';
  wrap('See who’s here and connect before you leave.', W / 2, qrY + qrSize + 140, W - 200, 58);

  ctx.fillStyle = '#974B35';
  ctx.font = '700 40px Inter, system-ui, sans-serif';
  ctx.fillText(`Open until ${formatTime(ev.closesAt)} · SYNC`, W / 2, H - 110);

  return canvas.toDataURL('image/png');
}

/**
 * Admin page for an event's live check-in: makes the code, shows the QR code and link to share, the
 * live count, and downloads the QR code or a printable A6 card. Opened from Curate › Check-in QR.
 */
const HostCheckIn = () => {
  const { eventId } = useParams();
  const { loading, isAdmin } = useAdmin();
  const { toast } = useToast();
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ev, setEv] = useState<CheckinEvent | null>(null);
  const [ref, setRef] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    if (loading || !isAdmin || !eventId || !UUID.test(eventId)) return;
    ensureCheckinCode(eventId).then(({ code: c, error: e }) => {
      setCode(c);
      setError(e);
    });
  }, [loading, isAdmin, eventId]);

  const refresh = useCallback(async () => {
    if (!code) return;
    const found = await fetchCheckinEvent(code);
    setEv(found);
    setRef((r) => r ?? refFromOrganizer(found?.organizerName));
  }, [code]);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), REFRESH_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  const url = useMemo(() => (code ? checkinUrl(window.location.origin, code, ref) : null), [code, ref]);

  useEffect(() => {
    if (!url) return;
    QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#1F110C', light: '#FFFFFF' } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [url]);

  const download = (dataUrl: string, name: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = name;
    a.click();
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: 'Link copied', description: 'Paste it in the group chat once people arrive.' });
    } catch {
      toast({ title: 'Could not copy', description: url });
    }
  };

  const card = async () => {
    if (!ev || !qr) return;
    try {
      download(await drawCard(ev, qr), `checkin-card-${code}.png`);
    } catch {
      toast({ title: 'Could not make the card', description: 'Download the QR code instead.', variant: 'destructive' });
    }
  };

  if (loading) return <main className="min-h-screen bg-background" aria-busy="true" />;

  if (!isAdmin) {
    return (
      <main className="min-h-screen bg-background">
        <div className="mx-auto flex max-w-md flex-col gap-4 px-4 py-12">
          <h1 className="font-display text-[28px] font-bold leading-9 text-[#C1694F]">Hosts only</h1>
          <p className="text-muted-foreground">Log in with the SYNC admin account to open an event’s check-in QR code.</p>
          <Link to="/login" className={secondaryLink}>Log in</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 pb-10 pt-10">
        <Link to="/curate" className="text-sm font-semibold text-[#974B35]">Back to Curate</Link>
        <div className="flex flex-col gap-2 text-center">
          <p className="text-xs text-muted-foreground">Host view{ev?.organizerName ? ` · ${ev.organizerName}` : ''}</p>
          <h1 className="font-display text-[32px] font-bold leading-10 text-[#C1694F]">Scan to check in</h1>
          {ev && (
            <p className="text-base text-muted-foreground">
              {ev.title} · {formatDay(ev.startsAt)}, {formatTime(ev.startsAt)}
            </p>
          )}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="mx-auto rounded-[20px] bg-white p-5 shadow-card">
          {qr ? (
            <img src={qr} alt={`QR code for ${url}`} className="h-60 w-60" />
          ) : (
            <div className="h-60 w-60" aria-busy="true" />
          )}
        </div>

        {ev && (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-[20px] bg-event-card px-5 py-4">
              <p className="font-display text-[32px] font-bold leading-10 text-[#C1694F]">{ev.checkedInCount}</p>
              <p className="text-sm text-[#586A66]">checked in</p>
            </div>
            <div className="rounded-[20px] bg-event-card px-5 py-4">
              <p className="pt-2 text-sm font-semibold text-[#586A66]">{ev.isOpen ? 'Open now' : 'Not open now'}</p>
              <p className="text-sm text-[#586A66]">
                {formatTime(ev.opensAt)}–{formatTime(ev.closesAt)}
              </p>
            </div>
          </div>
        )}
        {ev && <p className="text-center text-sm text-muted-foreground">{windowLabel(ev)}</p>}

        {ev && <NotifyCheckedIn ev={ev} />}

        <div>
          <Label htmlFor="ref" className="text-sm font-semibold text-[#5F716D]">Referral tag for sign-ups</Label>
          <Input
            id="ref"
            value={ref ?? ''}
            onChange={(e) => setRef(e.target.value.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 100))}
            className="mt-1.5 h-12 rounded-full px-5"
          />
          {url && <p className="mt-2 break-all text-xs text-muted-foreground">{url}</p>}
        </div>

        <div className="flex flex-col gap-3">
          <button type="button" onClick={copy} disabled={!url} className={cn(primaryCta, 'items-center justify-center rounded-full font-bold')}>
            Copy check-in link
          </button>
          <button
            type="button"
            onClick={card}
            disabled={!qr || !ev}
            className="mx-auto flex h-12 w-full max-w-md items-center justify-center rounded-full border border-[#974B35] bg-[#FCEBCA] px-6 text-base font-bold text-[#974B35] disabled:opacity-40"
          >
            Download printable card (A6)
          </button>
          <button type="button" onClick={() => qr && download(qr, `checkin-qr-${code}.png`)} disabled={!qr} className={secondaryLink}>
            Download QR code only
          </button>
        </div>
      </div>
    </main>
  );
};

/**
 * After the event: one tap sends everyone who checked in a "How was it?" notification (bell and
 * push) that opens the review and tagging. Once per event.
 */
const NotifyCheckedIn = ({ ev }: { ev: CheckinEvent }) => {
  const { toast } = useToast();
  const [sentAt, setSentAt] = useState<Date | null | undefined>(undefined);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const win = notifyWindow(ev);
  const msg = reviewMessage(ev.title);

  useEffect(() => {
    let live = true;
    void checkedInNotifiedAt(ev.eventId).then((d) => live && setSentAt(d));
    return () => {
      live = false;
    };
  }, [ev.eventId]);

  const send = async () => {
    setSending(true);
    const { count, error } = await notifyCheckedIn(ev.eventId);
    setSending(false);
    setConfirming(false);
    if (error) {
      toast({ title: 'Could not notify attendees', description: error, variant: 'destructive' });
      return;
    }
    setSentAt(new Date());
    toast({
      title: count === 1 ? 'Sent to 1 person' : `Sent to ${count} people`,
      description: 'They’ll see it in SYNC, and on their phone if they turned notifications on.',
    });
  };

  return (
    <section aria-labelledby="after-event" className="flex flex-col gap-3 rounded-[20px] bg-white px-5 py-4 shadow-card">
      <h2 id="after-event" className="text-[19px] font-semibold leading-6 text-[#5F716D]">After the event</h2>
      <p className="text-sm text-muted-foreground">
        Ask everyone who checked in ({ev.checkedInCount}) to rate the event and tag the people they met.
      </p>
      {sentAt ? (
        <p className="text-sm font-semibold text-[#586A66]">
          Sent {formatDay(sentAt)} at {formatTime(sentAt)}. People who check in later aren’t included.
        </p>
      ) : win.tooEarly ? (
        <p className="text-sm text-[#586A66]">Available from {formatTime(win.from)}, when the event ends.</p>
      ) : !win.open ? (
        <p className="text-sm text-[#586A66]">Tagging for this event has closed.</p>
      ) : confirming ? (
        <div className="flex flex-col gap-3">
          <div className="rounded-2xl bg-event-card px-4 py-3">
            <p className="text-sm font-semibold text-foreground">{msg.title}</p>
            <p className="text-sm text-muted-foreground">{msg.body}</p>
          </div>
          <div className="flex items-center justify-end gap-4">
            <button type="button" onClick={() => setConfirming(false)} className="min-h-11 px-2 text-sm font-semibold text-[#586A66]">
              Cancel
            </button>
            <button
              type="button"
              onClick={send}
              disabled={sending}
              className="min-h-11 rounded-full border border-[#974B35] bg-[#FCEBCA] px-5 text-sm font-bold text-[#974B35] disabled:opacity-40"
            >
              Send to {ev.checkedInCount} {ev.checkedInCount === 1 ? 'person' : 'people'}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={sentAt === undefined || ev.checkedInCount === 0}
          className="mx-auto flex h-12 w-full items-center justify-center rounded-full border border-[#974B35] bg-[#FCEBCA] px-6 text-base font-bold text-[#974B35] disabled:opacity-40"
        >
          Notify everyone who checked in
        </button>
      )}
    </section>
  );
};

export default HostCheckIn;
