import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import {
  HomeSection,
  homeLayout,
  moveInLayout,
  placesFromLayout,
  sectionId,
  useHomeSections,
  type LayoutItem,
} from '@/lib/homeSections';

const NEW_ID = '__new';
const TITLE_MAX = 60;
const SUB_MAX = 200;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Set to change an existing section; empty to add one. */
  editing?: HomeSection | null;
  /** Switch to changing another added section. */
  onEdit?: (section: HomeSection) => void;
}

/**
 * Adds a homefeed section (or changes one): its title, subheading and where it sits among the
 * homefeed's sections. Events go into it from the event list with Add to section.
 */
export default function AddSectionDialog({ open, onOpenChange, editing, onEdit }: Props) {
  const { toast } = useToast();
  const { sections, editable, reload } = useHomeSections();
  const [headline, setHeadline] = useState('');
  const [subheading, setSubheading] = useState('');
  const [layout, setLayout] = useState<LayoutItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const currentId = editing?.id ?? NEW_ID;

  // Start each time it opens: a new section goes straight after the community partners.
  useEffect(() => {
    if (!open) return;
    setHeadline(editing?.headline ?? '');
    setSubheading(editing?.subheading ?? '');
    setConfirmDelete(false);
    const draft: HomeSection = editing ?? {
      id: NEW_ID,
      headline: '',
      subheading: '',
      interestIds: [],
      eventIds: [],
      afterSection: 'partners',
      position: -1,
    };
    const others = sections.filter((s) => s.id !== draft.id);
    setLayout(homeLayout([...others, draft]));
    // Only when it opens: later loads must not undo the curator's moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);

  const index = layout.findIndex((it) => it.kind === 'section' && it.section.id === currentId);
  const title = headline.trim();

  const shown = useMemo(
    () =>
      layout.map((it) =>
        it.kind === 'section' && it.section.id === currentId
          ? { ...it, section: { ...it.section, headline: title || 'New section' } }
          : it,
      ),
    [layout, currentId, title],
  );

  const save = async () => {
    if (!title) return;
    setBusy(true);
    const id = editing?.id ?? sectionId(title, sections.map((s) => s.id));
    const places = placesFromLayout(layout);
    const mine = places.get(currentId)!;
    const row = {
      id,
      headline: title,
      subheading: subheading.trim(),
      after_section: mine.afterSection,
      position: mine.position,
      active: true,
      updated_at: new Date().toISOString(),
    };
    const { error } = editing
      ? await supabase.from('home_sections' as never).update(row as never).eq('id', id)
      : await supabase.from('home_sections' as never).insert({ ...row, interest_ids: [] } as never);
    if (error) {
      setBusy(false);
      toast({ title: 'Could not save the section', description: error.message });
      return;
    }
    // Other sections may have shifted to make room: save their new spots too.
    const moved = sections.filter((s) => {
      const p = places.get(s.id);
      return s.id !== id && p && (p.afterSection !== s.afterSection || p.position !== s.position);
    });
    const results = await Promise.all(
      moved.map((s) => {
        const p = places.get(s.id)!;
        return supabase
          .from('home_sections' as never)
          .update({ after_section: p.afterSection, position: p.position } as never)
          .eq('id', s.id);
      }),
    );
    await reload();
    setBusy(false);
    const failed = results.find((r) => r.error);
    if (failed) toast({ title: 'Saved, but the order of other sections did not update', description: failed.error!.message });
    else
      toast({
        title: editing ? 'Section saved' : `${title} added`,
        description: editing
          ? undefined
          : 'It shows on the homefeed once it has upcoming events. Tick events and use Add to section.',
      });
    onOpenChange(false);
  };

  const remove = async () => {
    if (!editing) return;
    setBusy(true);
    const { error } = await supabase
      .from('home_sections' as never)
      .update({ active: false, updated_at: new Date().toISOString() } as never)
      .eq('id', editing.id);
    await reload();
    setBusy(false);
    if (error) {
      toast({ title: 'Could not remove the section', description: error.message });
      return;
    }
    toast({ title: `${editing.headline} removed from the homefeed`, description: 'Its events stay published.' });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit section' : 'Add section'}</DialogTitle>
          <DialogDescription>
            A section on the homefeed for a set of events you choose. It shows while it has upcoming events
            {editing?.interestIds.length
              ? `, to members interested in ${editing.interestIds.join(', ')}.`
              : ', to every member.'}
          </DialogDescription>
        </DialogHeader>

        {!editable ? (
          <p className="text-sm text-muted-foreground">
            Sections can't be saved yet: the home sections migration hasn't been run in Supabase.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="section-title">Title</Label>
              <Input
                id="section-title"
                value={headline}
                maxLength={TITLE_MAX}
                placeholder="e.g. Get Race Ready!"
                onChange={(e) => setHeadline(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="section-subheading">Subheading</Label>
              <Textarea
                id="section-subheading"
                value={subheading}
                maxLength={SUB_MAX}
                rows={2}
                placeholder="One line on what these events have in common"
                onChange={(e) => setSubheading(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground text-right">
                {subheading.length}/{SUB_MAX}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Where it sits on the homefeed</p>
              <ol className="rounded-md border border-border divide-y divide-border">
                {shown.map((it) => {
                  const isMine = it.kind === 'section' && it.section.id === currentId;
                  const key = it.kind === 'section' ? it.section.id : it.anchor;
                  const label = it.kind === 'section' ? it.section.headline : it.label;
                  return (
                    <li
                      key={key}
                      className={`flex items-center justify-between gap-2 px-3 py-2 text-sm ${
                        isMine ? 'bg-primary/10 font-medium text-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      <span className="truncate">
                        {label}
                        {it.kind === 'section' && !isMine && <span className="ml-2 text-[11px]">added section</span>}
                      </span>
                      {it.kind === 'section' && !isMine && onEdit && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => onEdit(it.section)}>
                          Edit
                        </Button>
                      )}
                      {isMine && (
                        <span className="flex gap-1 shrink-0">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={index <= 0}
                            onClick={() => setLayout((l) => moveInLayout(l, currentId, -1))}
                          >
                            Move up
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={index >= layout.length - 1}
                            onClick={() => setLayout((l) => moveInLayout(l, currentId, 1))}
                          >
                            Move down
                          </Button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
              <p className="text-[11px] text-muted-foreground">
                Some built-in sections only show for some members, such as Happening today on days with events.
              </p>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {editing && editable ? (
            confirmDelete ? (
              <Button type="button" variant="outline" disabled={busy} onClick={remove}>
                Yes, remove it from the homefeed
              </Button>
            ) : (
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setConfirmDelete(true)}>
                Remove section
              </Button>
            )
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            {editable && (
              <Button type="button" disabled={busy || !title} onClick={save}>
                {editing ? 'Save' : 'Add section'}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
