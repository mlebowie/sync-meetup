import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Send, Users } from 'lucide-react';
import { Event } from '@/types/event';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ToastAction } from '@/components/ui/toast';
import { useToast } from '@/hooks/use-toast';
import { useInvites } from '@/context/InvitesContext';
import { useInviteCandidates } from '@/hooks/useInviteCandidates';
import { initials, namesSummary, sharedEventsLabel } from '@/lib/invites';
import { cn } from '@/lib/utils';

interface Props {
  event: Event;
  /** Called the first time the person picks someone (e.g. to hold off the auto-opening chat). */
  onEngage?: () => void;
  /** Called after invites are sent. */
  onSent?: (ids: string[]) => void;
  /** Taller list in the standalone dialog, shorter inside the Attend pop-up. */
  listClassName?: string;
  /** Outline Send button, for screens where another button is the main one. */
  quietSend?: boolean;
}

/** Pick mutual connections and send them an invite to `event`. */
const InviteFriendsPicker = ({ event, onEngage, onSent, listClassName, quietSend = false }: Props) => {
  const candidates = useInviteCandidates(event);
  const { invite, uninvite } = useInvites();
  const { toast } = useToast();
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const toggle = (id: string) => {
    if (selected.size === 0) onEngage?.();
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const [sending, setSending] = useState(false);

  const send = async () => {
    const ids = Array.from(selected);
    if (ids.length === 0 || sending) return;
    const nameOf = new Map(candidates.map(c => [c.participant.id, c.participant.name]));
    setSending(true);
    const { reached, error } = await invite(event.id, ids);
    setSending(false);
    if (error) {
      toast({ title: "Your invites didn't send", description: error, variant: 'destructive' });
      return;
    }
    setSelected(new Set());
    if (!reached.length) {
      toast({ title: 'No new invites to send', description: 'They may already be going, or already have an invite.' });
      return;
    }
    const names = reached.map(id => nameOf.get(id) ?? 'SYNC member');
    toast({
      title: `Invite${reached.length === 1 ? '' : 's'} sent to ${namesSummary(names)}`,
      description: event.title,
      action: (
        <ToastAction altText="Undo the invites" onClick={() => {
          void uninvite(event.id, reached).then(ok => {
            if (!ok) toast({ title: "The invites weren't taken back", description: 'Please try again in a moment.', variant: 'destructive' });
          });
        }}>
          Undo
        </ToastAction>
      ),
    });
    onSent?.(reached);
  };

  if (candidates.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground flex items-start gap-3">
        <Users className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
        <p>
          Once you and someone you've met connect with each other, you can invite them here.{' '}
          <Link to="/profile/connections" className="font-medium text-primary hover:underline">See your connections</Link>
        </p>
      </div>
    );
  }

  const count = selected.size;

  return (
    <div className="space-y-3">
      <ul className={cn('space-y-1 max-h-64 overflow-y-auto -mx-1 px-1', listClassName)} aria-label="Your mutual connections">
        {candidates.map(({ participant: p, sharedEvents, alreadyGoing, alreadyInvited }) => {
          const disabled = alreadyGoing || alreadyInvited;
          const checked = selected.has(p.id);
          const inputId = `invite-${event.id}-${p.id}`;
          return (
            <li key={p.id}>
              <label
                htmlFor={inputId}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-2 py-2 min-h-[56px] border-2 transition-colors',
                  checked ? 'border-primary bg-primary/5' : 'border-transparent',
                  disabled ? 'opacity-60 cursor-default' : 'cursor-pointer hover:bg-muted/60',
                )}
              >
                <Avatar className="h-10 w-10">
                  <AvatarImage src={p.avatar} alt="" />
                  <AvatarFallback>{initials(p.name)}</AvatarFallback>
                </Avatar>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold truncate">{p.name}</span>
                  <span className="block text-xs text-muted-foreground">{sharedEventsLabel(sharedEvents)}</span>
                </span>
                {alreadyGoing ? (
                  <span className="text-xs font-semibold text-accent-strong shrink-0">Already going</span>
                ) : alreadyInvited ? (
                  <span className="text-xs font-semibold text-muted-foreground shrink-0 inline-flex items-center gap-1">
                    <Check className="h-3 w-3" aria-hidden="true" /> Invited
                  </span>
                ) : (
                  <Checkbox
                    id={inputId}
                    checked={checked}
                    onCheckedChange={() => toggle(p.id)}
                    className="h-6 w-6 rounded-full shrink-0"
                    aria-label={`Invite ${p.name}`}
                  />
                )}
              </label>
            </li>
          );
        })}
      </ul>

      <Button className="w-full" variant={quietSend ? 'outline' : 'default'} onClick={send} disabled={count === 0 || sending}>
        <Send className="h-4 w-4 mr-2" />
        {count === 0 ? 'Choose who to invite' : `Send ${count} invite${count === 1 ? '' : 's'}`}
      </Button>
    </div>
  );
};

export default InviteFriendsPicker;
