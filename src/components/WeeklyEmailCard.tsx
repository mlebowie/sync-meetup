import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

export const WEEKLY_CARD_DISMISSED_KEY = 'sync.weeklyEmailCard.dismissed.v1';

/**
 * One-time home card asking signed-in members to turn on the Monday "This week in Porto for you"
 * email. It's a promotional email, so it needs an active yes: shown only while the account's
 * email_weekly is off, and "Not now" hides it for good on this device. The profile switch
 * ("This week in Porto") stays available either way.
 */
const WeeklyEmailCard = () => {
  const { toast } = useToast();
  const [userId, setUserId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (localStorage.getItem(WEEKLY_CARD_DISMISSED_KEY)) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      const id = data.session?.user.id ?? null;
      if (!id || cancelled) return;
      const { data: row } = await supabase.from('profiles').select('email_weekly').eq('id', id).maybeSingle();
      if (cancelled || !row || row.email_weekly) return;
      setUserId(id);
    })();
    return () => { cancelled = true; };
  }, []);

  if (!userId) return null;

  const dismiss = () => {
    localStorage.setItem(WEEKLY_CARD_DISMISSED_KEY, new Date().toISOString());
    setUserId(null);
  };

  const turnOn = async () => {
    setSaving(true);
    const { error } = await supabase.from('profiles').update({ email_weekly: true }).eq('id', userId);
    setSaving(false);
    if (error) {
      toast({ title: "Couldn't turn it on", description: 'Please try again in a moment.', variant: 'destructive' });
      return;
    }
    dismiss();
    toast({ title: 'Weekly picks are on', description: 'Your first email comes on Monday. Turn it off any time in your profile.' });
  };

  return (
    <section className="py-6" aria-labelledby="weekly-email-card-title">
      <div className="container px-4 md:px-6">
        <div className="max-w-5xl mx-auto rounded-2xl bg-[#F6E2CF]/60 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 id="weekly-email-card-title" className="text-lg font-light tracking-[0.015em] text-foreground">
              Event picks for your week
            </h3>
            <p className="text-sm text-muted-foreground mt-1">
              A short email on Mondays with a few events in Porto, picked from your interests. Stop it any time.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="ghost" className="h-12 rounded-full px-5 text-base font-normal" onClick={dismiss}>
              Not now
            </Button>
            <Button className="h-12 rounded-full px-6 text-base font-normal" onClick={turnOn} disabled={saving}>
              Turn on
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default WeeklyEmailCard;
