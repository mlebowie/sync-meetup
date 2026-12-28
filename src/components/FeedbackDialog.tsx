import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { primaryCta } from '@/lib/ctaStyles';

export type FeedbackKind = 'bug' | 'idea' | 'confusing' | 'love';

export const FEEDBACK_KINDS: { value: FeedbackKind; label: string }[] = [
  { value: 'bug', label: 'Something broke' },
  { value: 'confusing', label: 'Something was confusing' },
  { value: 'idea', label: 'An idea' },
  { value: 'love', label: 'Something I love' },
];

export const FEEDBACK_MAX = 2000;

/** The row saved in public.feedback. Anyone may send; only the admin can read it back. */
export const buildFeedbackRow = (
  kind: FeedbackKind,
  message: string,
  page: string,
  userAgent: string,
  userId: string | null,
) => ({
  kind,
  message: message.trim().slice(0, FEEDBACK_MAX),
  page: page.slice(0, 300),
  user_agent: userAgent.slice(0, 500),
  user_id: userId,
});

interface FeedbackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** "Send feedback": testers and members tell us what broke, confused them or worked well. */
const FeedbackDialog = ({ open, onOpenChange }: FeedbackDialogProps) => {
  const { pathname, search } = useLocation();
  const { toast } = useToast();
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!message.trim() || sending) return;
    setSending(true);
    setError(null);
    const { data } = await supabase.auth.getSession();
    const row = buildFeedbackRow(kind, message, pathname + search, navigator.userAgent, data.session?.user.id ?? null);
    // The table has no read access for members, so insert without asking for the row back.
    const { error: insertError } = await supabase.from('feedback').insert(row);
    setSending(false);
    if (insertError) {
      setError("Your feedback didn't send. Please try again in a moment.");
      return;
    }
    setMessage('');
    setKind('bug');
    onOpenChange(false);
    toast({ title: 'Thank you', description: 'We read every message.' });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-normal">Send feedback</DialogTitle>
          <DialogDescription>
            SYNC is still being tested. Tell us what happened and we'll look into it.
          </DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label="What is it about?" className="flex flex-wrap gap-2">
          {FEEDBACK_KINDS.map(option => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={kind === option.value}
              onClick={() => setKind(option.value)}
              className={`min-h-10 rounded-full border px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                kind === option.value
                  ? 'border-primary-text bg-primary-text/10 text-primary-text'
                  : 'border-border text-foreground hover:bg-secondary'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div>
          <label htmlFor="feedback-message" className="sr-only">Your feedback</label>
          <Textarea
            id="feedback-message"
            value={message}
            onChange={e => setMessage(e.target.value.slice(0, FEEDBACK_MAX))}
            placeholder={
              kind === 'bug'
                ? 'What were you doing, and what went wrong?'
                : 'Tell us more'
            }
            rows={5}
            className="rounded-2xl"
          />
          {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
          <p className="mt-2 text-xs text-muted-foreground">
            We also save the page you're on and your browser type, to help us fix problems.
          </p>
        </div>

        <Button type="button" className={primaryCta} onClick={send} disabled={!message.trim() || sending}>
          {sending ? 'Sending…' : 'Send'}
        </Button>
      </DialogContent>
    </Dialog>
  );
};

export default FeedbackDialog;
