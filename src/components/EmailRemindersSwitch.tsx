import { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

/** Profile setting: after an event, an email reminding you to tag the people you met. On by default. */
const EmailRemindersSwitch = () => {
  const { toast } = useToast();
  const [userId, setUserId] = useState<string | null>(null);
  const [on, setOn] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      const id = data.session?.user.id ?? null;
      if (!id || cancelled) return;
      const { data: row } = await supabase.from('profiles').select('email_reminders').eq('id', id).maybeSingle();
      if (cancelled || !row) return;
      setUserId(id);
      setOn(row.email_reminders);
    })();
    return () => { cancelled = true; };
  }, []);

  // Only for signed-in members with an account profile.
  if (!userId || on === null) return null;

  const change = async (next: boolean) => {
    setOn(next);
    const { error } = await supabase.from('profiles').update({ email_reminders: next }).eq('id', userId);
    if (error) {
      setOn(!next);
      toast({ title: "Couldn't save that", description: 'Please try again in a moment.', variant: 'destructive' });
    }
  };

  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <Label htmlFor="email-reminders" className="text-sm font-medium text-foreground">Email reminders</Label>
        <p id="email-reminders-hint" className="mt-0.5 text-sm text-muted-foreground">
          Remind me to tag the people I met after an event, and tell me when someone tags me back or messages me.
        </p>
      </div>
      <Switch id="email-reminders" checked={on} onCheckedChange={change} aria-describedby="email-reminders-hint" className="mt-0.5 shrink-0" />
    </div>
  );
};

export default EmailRemindersSwitch;
