import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';

interface Suggestion {
  id: string;
  created_at: string;
  url: string;
  note: string | null;
  status: string;
}

const sentLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Lisbon' });

interface Props {
  /** Tells /curate how many new suggestions there are, for the tab label. */
  onCount?: (n: number) => void;
}

/** Event links members sent from "Suggest an event" on the home page, newest first. */
export default function EventSuggestionsPanel({ onCount }: Props) {
  const { toast } = useToast();
  const [rows, setRows] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDone, setShowDone] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('event_suggestions')
      .select('id, created_at, url, note, status')
      .order('created_at', { ascending: false })
      .limit(200);
    setLoading(false);
    if (error) {
      toast({ title: "Couldn't load suggestions", description: error.message, variant: 'destructive' });
      return;
    }
    setRows(data ?? []);
    onCount?.((data ?? []).filter(r => r.status === 'new').length);
  }, [onCount, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const mark = async (id: string, status: 'added' | 'declined' | 'new') => {
    setBusy(id);
    const { error } = await supabase.from('event_suggestions').update({ status }).eq('id', id);
    setBusy(null);
    if (error) {
      toast({ title: "Couldn't update", description: error.message, variant: 'destructive' });
      return;
    }
    const next = rows.map(r => (r.id === id ? { ...r, status } : r));
    setRows(next);
    onCount?.(next.filter(r => r.status === 'new').length);
  };

  if (loading) {
    return (
      <div className="py-16 grid place-items-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const shown = rows.filter(r => showDone || r.status === 'new');
  const doneCount = rows.length - rows.filter(r => r.status === 'new').length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          Links members sent from "Suggest an event" on the home page.
        </p>
        {doneCount > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setShowDone(v => !v)}>
            {showDone ? 'Hide handled' : `Show handled (${doneCount})`}
          </Button>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">No new suggestions.</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {shown.map(row => (
            <li key={row.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <a
                  href={row.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-1.5 break-all font-medium text-primary-text hover:underline"
                >
                  {row.url}
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
                {row.note && <p className="mt-1 whitespace-pre-line text-sm text-foreground">{row.note}</p>}
                <p className="mt-1 text-xs text-muted-foreground">
                  Sent {sentLabel(row.created_at)}
                  {row.status !== 'new' && ` · ${row.status === 'added' ? 'Added' : 'Not a fit'}`}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                {row.status === 'new' ? (
                  <>
                    <Button size="sm" disabled={busy === row.id} onClick={() => mark(row.id, 'added')}>
                      Added
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy === row.id} onClick={() => mark(row.id, 'declined')}>
                      Not a fit
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="ghost" disabled={busy === row.id} onClick={() => mark(row.id, 'new')}>
                    Undo
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
