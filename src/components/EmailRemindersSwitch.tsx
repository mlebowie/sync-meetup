import { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

type Column = 'email_reminders' | 'email_weekly';

const COPY: Record<Column, { label: string; hint: string }> = {
  email_reminders: {
    label: 'Email reminders',
    hint: 'Remind me to tag the people I met after an event, and tell me when someone tags me back or messages me.',
  },
  email_weekly: {
    label: 'This week in Porto',
    hint: 'A Monday email with a few events this week, picked from my interests.',
  },
};

/**
 * Profile email settings, saved on the account profile:
 *   email_reminders: after-event reminders and connection emails. On by default.
 *   email_weekly: the Monday "This week in Porto for you" email. Opt-in.
 * Both can also be turned off from the link in each email.
 */
const EmailRemindersSwitch = ({ column = 'email_reminders' }: { column?: Column }) => {
  const { toast } = useToast();
  const [userId, setUserId] = useState<string | null>(null);
  const [on, setOn] = useState<boolean | null>(null);
  const id = column.replace('_', '-');
  const copy = COPY[column];

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user.id ?? null;
      if (!uid || cancelled) return;
      const { data: row } = await supabase.from('profiles').select(column).eq('id', uid).maybeSingle();
      if (cancelled || !row) return;
      setUserId(uid);
      setOn(Boolean((row as Record<Column, boolean>)[column]));
    })();
    return () => { cancelled = true; };
  }, [column]);

  // Only for signed-in members with an account profile.
  if (!userId || on === null) return null;

  const change = async (next: boolean) => {
    setOn(next);
    const { error } = await supabase.from('profiles').update({ [column]: next } as Partial<Record<Column, boolean>>).eq('id', userId);
    if (error) {
      setOn(!next);
      toast({ title: "Couldn't save that", description: 'Please try again in a moment.', variant: 'destructive' });
    }
  };

  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <Label htmlFor={id} className="text-sm font-medium text-foreground">{copy.label}</Label>
        <p id={`${id}-hint`} className="mt-0.5 text-sm text-muted-foreground">{copy.hint}</p>
      </div>
      <Switch id={id} checked={on} onCheckedChange={change} aria-describedby={`${id}-hint`} className="mt-0.5 shrink-0" />
    </div>
  );
};

export default EmailRemindersSwitch;
