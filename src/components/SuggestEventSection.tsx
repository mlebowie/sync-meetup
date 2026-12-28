import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';

export const SUGGESTION_NOTE_MAX = 500;

/** Turns what someone pasted into a link we can store, or null if it isn't one. */
export const normaliseEventLink = (raw: string): string | null => {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (!url.hostname.includes('.')) return null;
    return url.toString().slice(0, 500);
  } catch {
    return null;
  }
};

/** "Suggest an event": members send a link to something good in Porto; it lands in /curate → Suggestions. */
const SuggestEventSection = () => {
  const [link, setLink] = useState('');
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error' | 'invalid'>('idle');

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = normaliseEventLink(link);
    if (!url) {
      setState('invalid');
      return;
    }
    setState('sending');
    const { data } = await supabase.auth.getSession();
    const { error } = await supabase.from('event_suggestions').insert({
      url,
      note: note.trim() ? note.trim().slice(0, SUGGESTION_NOTE_MAX) : null,
      user_id: data.session?.user.id ?? null,
    });
    if (error) {
      setState('error');
      return;
    }
    setLink('');
    setNote('');
    setState('sent');
  };

  return (
    <section className="py-8 md:py-12">
      <div className="container px-4 md:px-6">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-xl md:text-2xl font-light tracking-[0.015em] text-foreground">Suggest an event</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Know something good happening in Porto? Send us the link and we'll take a look.
          </p>

          {state === 'sent' ? (
            <div className="mt-5" role="status">
              <p className="text-base text-foreground">Thank you. We'll check it and add it if it's a good fit.</p>
              <button
                type="button"
                onClick={() => setState('idle')}
                className="mt-2 inline-flex min-h-11 items-center rounded text-sm font-medium text-primary-text hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Suggest another
              </button>
            </div>
          ) : (
            <form onSubmit={send} className="mt-5 max-w-md space-y-3" noValidate>
              <div>
                <label htmlFor="suggest-link" className="sr-only">Link to the event</label>
                <Input
                  id="suggest-link"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  value={link}
                  onChange={e => {
                    setLink(e.target.value);
                    if (state === 'invalid' || state === 'error') setState('idle');
                  }}
                  placeholder="Link to the event"
                  aria-invalid={state === 'invalid'}
                  aria-describedby={state === 'invalid' ? 'suggest-link-error' : undefined}
                  className="h-12 rounded-full px-5"
                />
                {state === 'invalid' && (
                  <p id="suggest-link-error" className="mt-2 px-5 text-sm text-destructive">
                    Please paste the full link, for example from Meetup or Instagram.
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="suggest-note" className="sr-only">Why you'd recommend it (optional)</label>
                <Textarea
                  id="suggest-note"
                  value={note}
                  onChange={e => setNote(e.target.value.slice(0, SUGGESTION_NOTE_MAX))}
                  placeholder="Why you'd recommend it (optional)"
                  rows={2}
                  className="rounded-3xl px-5 py-3"
                />
              </div>
              {state === 'error' && (
                <p className="px-5 text-sm text-destructive">Your suggestion didn't send. Please try again in a moment.</p>
              )}
              <Button
                type="submit"
                variant="outline"
                disabled={!link.trim() || state === 'sending'}
                className="h-12 rounded-full px-6 text-base font-normal border-primary-text text-primary-text hover:bg-primary-text/10 hover:text-primary-hover"
              >
                {state === 'sending' ? 'Sending…' : 'Send suggestion'}
              </Button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};

export default SuggestEventSection;
