import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, Loader2, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';

export interface PushMember {
  user_id: string;
  name: string | null;
  photo: string | null;
  founding_member_no: number | null;
  devices: number;
}

type LogRow = {
  id: string; title: string; body: string; url: string; recipients: number; everyone: boolean;
  created_at: string; sent_at: string | null; members: number | null; devices: number | null; delivered: number | null;
};

export const TITLE_MAX = 60;
export const BODY_MAX = 240;

/** What the message looks like for one member: {first_name} and {member_no} filled in (as the server does). */
export const fillPreview = (text: string, m?: Pick<PushMember, 'name' | 'founding_member_no'> | null) =>
  text
    .replace(/\{first_name\}/g, m?.name?.split(' ')[0] || 'there')
    .replace(/\{member_no\}/g, m?.founding_member_no != null ? String(m.founding_member_no) : '')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();

/** A SYNC link or path becomes a path on SYNC ("/"); anything else is refused (null). */
export const toAppPath = (raw: string): string | null => {
  const v = raw.trim();
  if (!v) return '/';
  if (v.startsWith('/')) return v;
  try {
    const u = new URL(v);
    return /(^|\.)sync-meetup\.app$/.test(u.hostname) ? `${u.pathname}${u.search}${u.hash}` || '/' : null;
  } catch {
    return null;
  }
};

/** Matches name or founding number ("46", "#46"). */
export const matchesMember = (m: PushMember, q: string) => {
  const t = q.trim().toLowerCase().replace(/^#/, '');
  if (!t) return true;
  return (m.name ?? '').toLowerCase().includes(t) || (m.founding_member_no != null && String(m.founding_member_no) === t);
};

const memberLabel = (m: PushMember) =>
  `${m.name ?? 'No name'}${m.founding_member_no != null ? ` · Founding member #${m.founding_member_no}` : ''}`;

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });

/** Notify tab on /curate: send a push notification to chosen members or everyone with notifications on. */
const AdminPushPanel = () => {
  const { toast } = useToast();
  const [members, setMembers] = useState<PushMember[] | null>(null);
  const [log, setLog] = useState<LogRow[]>([]);
  const [everyone, setEveryone] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('SYNC');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);

  const loadLog = useCallback(() => {
    supabase.rpc('admin_push_log').then(({ data }) => setLog((data ?? []) as LogRow[]));
  }, []);

  useEffect(() => {
    supabase.rpc('admin_push_members').then(({ data, error }) => {
      if (error) toast({ title: 'Could not load members', description: error.message, variant: 'destructive' });
      setMembers((data ?? []) as PushMember[]);
    });
    loadLog();
  }, [toast, loadLog]);

  const byId = useMemo(() => new Map((members ?? []).map(m => [m.user_id, m])), [members]);
  const reachable = useMemo(() => (members ?? []).filter(m => m.devices > 0), [members]);
  const matches = useMemo(
    () => (query.trim() ? (members ?? []).filter(m => matchesMember(m, query) && !picked.includes(m.user_id)).slice(0, 8) : []),
    [members, query, picked],
  );

  const recipients = everyone ? reachable : picked.map(id => byId.get(id)!).filter(Boolean);
  const withDevice = recipients.filter(m => m.devices > 0);
  const path = toAppPath(link);
  const canSend = !!title.trim() && !!body.trim() && path !== null && withDevice.length > 0 && !sending;
  const sample = withDevice[0] ?? recipients[0] ?? null;

  const send = async () => {
    setSending(true);
    const { error } = await supabase.rpc('admin_send_push', {
      p_title: title.trim(),
      p_body: body.trim(),
      p_url: path ?? '/',
      p_user_ids: everyone ? null : withDevice.map(m => m.user_id),
    });
    setSending(false);
    setConfirming(false);
    if (error) {
      toast({ title: 'Not sent', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Sending', description: `To ${withDevice.length} member${withDevice.length === 1 ? '' : 's'}.` });
    setBody('');
    setPicked([]);
    setEveryone(false);
    // Delivery takes a few seconds; refresh the log to show it.
    loadLog();
    setTimeout(loadLog, 4000);
    setTimeout(loadLog, 10000);
  };

  if (!members) {
    return <div className="flex justify-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  }

  const who = everyone
    ? `everyone with notifications on (${withDevice.length} member${withDevice.length === 1 ? '' : 's'})`
    : withDevice.length === 1 ? memberLabel(withDevice[0]) : `${withDevice.length} members`;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-6 max-w-2xl">
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Send to</h3>
          <div className="flex flex-wrap gap-2">
            {[false, true].map(all => (
              <button
                key={String(all)}
                type="button"
                onClick={() => setEveryone(all)}
                className={`rounded-full px-3.5 min-h-9 text-sm ${everyone === all ? 'bg-primary text-primary-foreground font-semibold' : 'bg-muted text-muted-foreground'}`}
              >
                {all ? `Everyone with notifications on (${reachable.length})` : 'Chosen members'}
              </button>
            ))}
          </div>

          {!everyone && (
            <div className="space-y-2">
              {picked.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {picked.map(id => {
                    const m = byId.get(id)!;
                    return (
                      <span key={id} className="inline-flex items-center gap-1.5 rounded-full bg-muted pl-3 pr-1.5 py-1 text-sm">
                        {memberLabel(m)}
                        <button type="button" aria-label={`Remove ${m.name ?? 'member'}`} onClick={() => setPicked(p => p.filter(x => x !== id))}
                          className="rounded-full p-0.5 hover:bg-background">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
              <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name or founding member number" />
              {matches.length > 0 && (
                <ul className="rounded-lg border divide-y">
                  {matches.map(m => (
                    <li key={m.user_id}>
                      <button
                        type="button"
                        disabled={m.devices === 0}
                        onClick={() => { setPicked(p => [...p, m.user_id]); setQuery(''); }}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-50 disabled:hover:bg-transparent"
                      >
                        <span>{memberLabel(m)}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {m.devices > 0 ? `Notifications on${m.devices > 1 ? ` (${m.devices} devices)` : ''}` : 'Notifications off'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {query.trim() && matches.length === 0 && <p className="text-sm text-muted-foreground">No member matches.</p>}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Message</h3>
          <div>
            <label htmlFor="push-title" className="text-xs text-muted-foreground">Title</label>
            <Input id="push-title" value={title} maxLength={TITLE_MAX} onChange={e => setTitle(e.target.value)} />
          </div>
          <div>
            <label htmlFor="push-body" className="text-xs text-muted-foreground">Text</label>
            <Textarea id="push-body" value={body} maxLength={BODY_MAX} rows={3} onChange={e => setBody(e.target.value)}
              placeholder="Hello Founding Member #{member_no}, find your next event this week on SYNC." />
            <p className="mt-1 text-xs text-muted-foreground">
              {'{first_name}'} and {'{member_no}'} are filled in for each member. {body.length}/{BODY_MAX}
            </p>
          </div>
          <div>
            <label htmlFor="push-link" className="text-xs text-muted-foreground">Opens (optional)</label>
            <Input id="push-link" value={link} onChange={e => setLink(e.target.value)} placeholder="A sync-meetup.app link. Leave empty for the home page." />
            {path === null && <p className="mt-1 text-xs text-destructive">Use a sync-meetup.app link or a path such as /profile.</p>}
          </div>
        </section>

        <Button onClick={() => setConfirming(true)} disabled={!canSend}>
          {withDevice.length > 0 ? `Send to ${withDevice.length} member${withDevice.length === 1 ? '' : 's'}` : 'Send'}
        </Button>
      </div>

      <aside className="space-y-6">
        <div>
          <h3 className="text-sm font-semibold mb-2">Preview{sample?.name ? ` for ${sample.name.split(' ')[0]}` : ''}</h3>
          <div className="flex gap-3 rounded-2xl bg-muted/70 p-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#586964] text-white"><Bell className="h-4 w-4" /></div>
            <div className="min-w-0 text-sm">
              <p className="font-semibold truncate">{fillPreview(title, sample) || 'Title'}</p>
              <p className="text-muted-foreground whitespace-pre-line">{fillPreview(body, sample) || 'Your message'}</p>
            </div>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Only members who turned on notifications get it. On iPhone that means SYNC is on their Home Screen.
          </p>
        </div>

        <div>
          <h3 className="text-sm font-semibold mb-2">Sent</h3>
          {log.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing sent yet.</p>
          ) : (
            <ul className="space-y-3">
              {log.map(r => (
                <li key={r.id} className="text-sm">
                  <p className="text-xs text-muted-foreground">
                    {when(r.created_at)} · {r.everyone ? 'Everyone' : `${r.recipients} member${r.recipients === 1 ? '' : 's'}`} ·{' '}
                    {r.sent_at ? `Delivered to ${r.delivered ?? 0} of ${r.devices ?? 0} device${r.devices === 1 ? '' : 's'}` : 'Sending…'}
                  </p>
                  <p className="font-medium">{r.title}</p>
                  <p className="text-muted-foreground">{r.body}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send this notification?</AlertDialogTitle>
            <AlertDialogDescription>
              To {who}. It can't be taken back once sent.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={e => { e.preventDefault(); void send(); }} disabled={sending}>
              {sending ? 'Sending…' : 'Send'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminPushPanel;
