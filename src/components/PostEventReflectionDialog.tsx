import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Event, Participant } from '@/types/event';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { secondaryLink } from '@/lib/ctaStyles';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { MessageCircle, Lock } from 'lucide-react';
import PhotoSourceMenu from './PhotoSourceMenu';
import { useActivityHistory } from '@/context/ActivityHistoryContext';
import { useEventRatings, FriendRating } from '@/context/EventRatingContext';
import { useEventMedia } from '@/context/EventMediaContext';
import { getUserProfile } from '@/lib/userProfile';
import { useToast } from '@/hooks/use-toast';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { prepareProfilePhoto } from '@/lib/profilePhoto';
import { confirmAttendanceDb, declineAttendanceDb, dismissTagReminder, finishReviewDb, isDbId, loadTaggablePeople, sendTagsDb, useConnectionsDb } from '@/lib/connectionsDb';

interface Props {
  event: Event | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenDM?: (participantId: string, metAtEventTitle?: string) => void;
  /** 'pick' skips the rating and opens on tagging (from the home card "Tag people"). */
  startAt?: 'rate' | 'pick';
}

const RATING_OPTIONS: { value: FriendRating; label: string }[] = [
  { value: 'definitely', label: 'Definitely' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'no', label: 'Probably not' },
];

type Step = 'rate' | 'pick' | 'photo' | 'chat' | 'done';

/** Three small dots under the buttons: where you are in the three optional steps, without a "Step N of 3" label. */
const StepDots = ({ current }: { current: 1 | 2 | 3 }) => (
  <div className="mt-4 flex justify-center gap-2" role="img" aria-label={`Step ${current} of 3`}>
    {[1, 2, 3].map(n => (
      <span
        key={n}
        className={`h-1.5 w-1.5 rounded-full ${n === current ? 'bg-primary' : 'bg-border'}`}
      />
    ))}
  </div>
);

const PostEventReflectionDialog = ({ event, open, onOpenChange, onOpenDM, startAt = 'rate' }: Props) => {
  const { tagAttendee, hasTaggedMe } = useActivityHistory();
  const { rateEvent, myRating } = useEventRatings();
  const { addPhoto } = useEventMedia();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState<Step>('rate');
  const [rating, setRating] = useState<FriendRating | null>(null);
  const [comment, setComment] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [tagged, setTagged] = useState<Participant[]>([]);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  // Signed-in members at a live event: attendance is confirmed and tags are saved in the database.
  const db = useConnectionsDb();
  const realMode = !!db.userId && isDbId(event?.id);
  const [realOptions, setRealOptions] = useState<Participant[]>([]);
  const [pickProblem, setPickProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Checked in or confirmed already: they went, so "I didn't go" isn't offered.
  const alreadyWent = realMode && !!event && !!db.attendance.get(event.id)?.confirmed;
  // Closing the matches screen without messaging anyone asks once: "Say hello before you go?"
  const [confirmLeave, setConfirmLeave] = useState(false);

  // Real members: saying how it was (or skipping) confirms you went, which opens tagging for 72 hours.
  const loadPick = useCallback(async (eventId: string) => {
    setBusy(true);
    const problem = await confirmAttendanceDb(eventId);
    const people = problem ? [] : await loadTaggablePeople(eventId);
    setBusy(false);
    setRealOptions(people);
    setPickProblem(
      problem
        ?? (people.length === 0
          ? "No one else has confirmed yet. Tagging stays open for 72 hours after the event, so check back later."
          : null),
    );
  }, []);

  useEffect(() => {
    if (open) {
      setStep('rate');
      // Rated before: start from that answer, so opening this again never wipes a saved review.
      const saved = event ? myRating(event.id) : undefined;
      setRating(saved?.value ?? null);
      setComment(saved?.comment ?? '');
      setPicked([]);
      setTagged([]);
      setPhotoUrl(null);
      setPhotoCaption('');
      setRealOptions([]);
      setPickProblem(null);
      setConfirmLeave(false);
      if (startAt === 'pick' && realMode && event) {
        setStep('pick');
        void loadPick(event.id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, event?.id]);

  // Members see the people who were there, from the database.
  const options = useMemo<Participant[]>(
    () => (realMode ? realOptions : event?.participants ?? []),
    [event?.participants, realMode, realOptions],
  );

  if (!event) return null;

  // People who tagged you back: their chats are open.
  const unlocked = tagged.filter(p => hasTaggedMe(p.id));
  const firstName = (p: Participant) => p.name.split(' ')[0];

  // The close button, Escape, a tap outside and Done all come through here. On the matches screen
  // with chats open, the first try shows a reminder to reach out instead of closing.
  const requestClose = (next: boolean) => {
    if (!next && step === 'chat' && unlocked.length > 0 && !confirmLeave) {
      setConfirmLeave(true);
      return;
    }
    onOpenChange(next);
  };

  const leaveForLater = () => {
    onOpenChange(false);
    toast({
      title: unlocked.length === 1 ? `${firstName(unlocked[0])} is waiting to hear from you` : 'Your new connections are waiting',
      description: "Find them in Messages any time this week. We'll remind you in your notifications.",
    });
  };

  const toggle = (id: string) => {
    setPicked(prev => prev.includes(id)
      ? prev.filter(x => x !== id)
      : prev.length >= 3 ? prev : [...prev, id]);
  };

  const goToPick = async () => {
    // Back to rate an event they already tagged people from: nothing left to ask there.
    if (realMode && db.signals.some(x => x.eventId === event.id)) {
      setStep('photo');
      return;
    }
    if (realMode) await loadPick(event.id);
    setStep('pick');
  };

  // "I didn't go": no attendance, no more reminders about this event, and the window closes.
  const didntGo = async () => {
    if (realMode) {
      setBusy(true);
      const problem = await declineAttendanceDb(event.id);
      setBusy(false);
      if (problem) {
        toast({ title: "That didn't save", description: problem, variant: 'destructive' });
        return;
      }
    }
    dismissTagReminder(event.id);
    onOpenChange(false);
    toast({ title: 'Thanks for letting us know', description: "We won't ask about this event again." });
  };

  const submitRating = () => {
    if (!rating) return;
    rateEvent(event.id, rating, comment.trim() || undefined);
    void goToPick();
  };

  const submitTags = async () => {
    if (realMode) {
      setBusy(true);
      const { mutual, error } = await sendTagsDb(event.id, picked);
      setBusy(false);
      if (error) {
        toast({ title: "Your tags didn't save", description: error, variant: 'destructive' });
        return;
      }
      setTagged(options.filter(p => picked.includes(p.id)));
      toast({
        title: `Tagged ${picked.length} ${picked.length === 1 ? 'person' : 'people'}`,
        description: mutual.length > 0
          ? `${mutual.length} of them tagged you back. Your chat is open.`
          : 'Stays private. If they tag you too, your chat opens.',
      });
      setStep('photo');
      return;
    }
    picked.forEach(id => tagAttendee({
      participantId: id,
      eventId: event.id,
      eventTitle: event.title,
      eventCategory: event.category,
      taggedAt: new Date(),
    }));
    setTagged(options.filter(p => picked.includes(p.id)));
    const mutuals = picked.filter(hasTaggedMe);
    toast({
      title: `Tagged ${picked.length} ${picked.length === 1 ? 'person' : 'people'}`,
      description: mutuals.length > 0
        ? `${mutuals.length} of them tagged you back. DMs unlocked.`
        : 'Stays private. If they tag you too, DMs unlock automatically.',
    });
    setStep('photo');
  };

  const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = ''; // so the same photo can be picked again
    // Made smaller (and iPhone HEIC converted), so it shows everywhere and fits this device's storage.
    setBusy(true);
    try {
      setPhotoUrl(await prepareProfilePhoto(file, 1200));
    } catch {
      toast({ title: "That photo didn't open", description: 'Try a JPG or PNG instead.', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const finishPhoto = async (post: boolean) => {
    if (post && photoUrl) {
      const profile = getUserProfile();
      setBusy(true);
      const problem = await addPhoto({
        eventId: event.id,
        url: photoUrl,
        caption: photoCaption.trim() || undefined,
        ownerId: 'me',
        ownerName: profile ? `${profile.firstName} ${profile.lastName}`.trim() : 'You',
        ownerAvatar: profile?.photo,
      });
      setBusy(false);
      if (problem) {
        toast({ title: "Your photo wasn't shared", description: problem, variant: 'destructive' });
        return;
      }
      toast(realMode
        ? { title: 'Photo shared', description: 'Others who confirmed they went can see it. Find it under Past events on your calendar.' }
        : { title: 'Photo added', description: 'It is saved on this device.' });
    }
    // The last step: sharing or skipping both finish the event, so nothing asks about it again.
    void finishReviewDb(event.id);
    const mutuals = picked.filter(hasTaggedMe);
    if (mutuals.length > 0) {
      setStep('chat');
      return;
    }
    setStep('done');
  };

  // Open the 1:1 chat with them. Pages that host messages pass onOpenDM; anywhere else (the
  // notifications bell, the calendar) goes to the home page, which opens the chat from the address.
  const startChat = (p: Participant) => {
    onOpenChange(false);
    if (onOpenDM) {
      onOpenDM(p.id, event.title);
      return;
    }
    navigate(`/?messages=1&with=${encodeURIComponent(p.id)}&met=${encodeURIComponent(event.title)}`);
  };

  return (
    <Dialog open={open} onOpenChange={requestClose}>
      <DialogContent className="max-w-lg">
        {step === 'rate' && (
          <>
            <DialogHeader>
              <DialogTitle>Would you bring a friend to {event.title} next time?</DialogTitle>
              {/* The "friend-worthy" score is a V1 feature (project timeline); answers are still saved for it. */}
              <DialogDescription className="sr-only">Choose one answer.</DialogDescription>
            </DialogHeader>

<div className="py-2">
              {/* Answers: one per line, the same pill shape as the primary button, label only.
                  Selected: sage at 80%; ruby stays for the Next button. */}
              <div className="flex flex-col gap-3">
                {RATING_OPTIONS.map(opt => {
                  const selected = rating === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setRating(opt.value)}
                      className={`flex h-12 w-full items-center justify-start gap-3 rounded-full border px-5 text-base transition ${
                        selected ? 'border-transparent bg-[#9EAFAB]/80 text-[#1F110C]' : 'border-border text-foreground hover:bg-secondary'
                      }`}
                    >
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
              <Textarea
                className="mt-3 min-h-[88px] rounded-2xl px-5 py-3 text-base"
                value={comment}
                onChange={e => setComment(e.target.value)}
                placeholder="Write a short review (optional)"
                aria-label="Your review"
                maxLength={500}
                rows={3}
              />
            </div>

            <div className="mt-2 flex flex-col items-center">
              <Button className="h-12 w-full text-base font-normal" disabled={!rating || busy} onClick={submitRating}>Next</Button>
              {/* Skipping the question moves on to tagging; only the close button ends the reflection. */}
              <button type="button" onClick={() => void goToPick()} className={secondaryLink}>Skip</button>
              {/* Skip counts as going; this is the honest way out for someone who didn't make it. */}
              {!alreadyWent && (
                <button type="button" disabled={busy} onClick={() => void didntGo()} className={cn(secondaryLink, 'mt-0 text-sm font-normal text-muted-foreground hover:text-foreground')}>
                  I didn't go
                </button>
              )}
            </div>
            <StepDots current={1} />
          </>
        )}

        {step === 'pick' && (
          <>
            {/* Centred; progress is shown by the dots under the buttons. */}
            <DialogHeader className="items-center text-center sm:text-center">
              {/* The instruction is the heading: the notification that opens this already asks "Who did you click with?" */}
              <DialogTitle className="text-xl font-semibold leading-7 text-primary-text">Tag up to 3 people</DialogTitle>
              <DialogDescription className="text-center">
                <span className="block">from {event.title} you'd like to see again.</span>
                <span className="mt-3 block">If they tag you back, your conversation unlocks.</span>
              </DialogDescription>
            </DialogHeader>

            {pickProblem && <p className="py-2 text-center text-sm text-muted-foreground">{pickProblem}</p>}

            <div className="grid grid-cols-3 gap-3 py-2 max-h-[320px] overflow-y-auto">
              {options.map(p => {
                const selected = picked.includes(p.id);
                return (
                  // Selected: sage at 80% (as on every selection), no tick, no outline; ruby stays for the Tag button.
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggle(p.id)}
                    className={`relative flex flex-col items-center gap-2 p-2 rounded-xl transition ${
                      selected ? 'bg-[#9EAFAB]/80' : 'hover:bg-secondary'
                    }`}
                  >
                    <img src={p.avatar} alt="" className="w-14 h-14 rounded-full object-cover" />
                    <span className="text-xs text-foreground line-clamp-1 w-full text-center">{p.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Between the tiles and the button, so the count sits next to the action it enables. */}
            <p className="text-center text-xs font-medium text-muted-foreground">{picked.length} of 3 selected</p>

            {/* One clear action; the way out is a quiet, honest text link rather than a second button. */}
            <div className="mt-2 flex flex-col items-center">
              <Button className="h-12 w-full text-base font-normal" disabled={picked.length === 0 || busy} onClick={submitTags}>
                Tag {picked.length || ''} {picked.length === 1 ? 'person' : picked.length ? 'people' : ''}
              </Button>
              <button
                type="button"
                onClick={() => {
                  if (realMode) dismissTagReminder(event.id);
                  setStep('photo');
                }}
                className={secondaryLink}
              >
                No one this time
              </button>
            </div>
            <StepDots current={2} />
          </>
        )}

        {step === 'photo' && (
          <>
            <DialogHeader>
              <DialogTitle>Share a photo from {event.title}</DialogTitle>
              <DialogDescription>
                {realMode
                  ? 'Others who confirmed they went will see it with your first name. Check that the people in it are happy to be shown.'
                  : 'It is saved on this device.'}
              </DialogDescription>
            </DialogHeader>

            <div className="py-2 space-y-3">
              {photoUrl ? (
                <div className="relative rounded-xl overflow-hidden border border-border">
                  <img src={photoUrl} alt="Event photo preview" className="w-full h-48 object-cover" />
                  <PhotoSourceMenu onPick={onPickFile} change />
                </div>
              ) : (
                <PhotoSourceMenu onPick={onPickFile} />
              )}

              <Input
                value={photoCaption}
                onChange={e => setPhotoCaption(e.target.value)}
                placeholder="Caption (optional)"
                maxLength={100}
              />
              {realMode && (
                <p className="text-xs text-muted-foreground">The most-liked photo comes first. You can remove yours at any time.</p>
              )}
            </div>

            <div className="mt-2 flex flex-col items-center">
              <Button className="h-12 w-full text-base font-normal" disabled={!photoUrl || busy} onClick={() => void finishPhoto(true)}>{busy ? 'One moment' : 'Share photo'}</Button>
              <button type="button" disabled={busy} onClick={() => void finishPhoto(false)} className={secondaryLink}>Skip</button>
            </div>
            <StepDots current={3} />
          </>
        )}

        {step === 'done' && (
          <>
            <DialogHeader className="items-center text-center sm:text-center">
              <DialogTitle>You're all set</DialogTitle>
              <DialogDescription className="text-center">
                <span className="block">We won't ask about {event.title} again.</span>
                <span className="mt-3 block">It stays under Past events in your calendar.</span>
              </DialogDescription>
            </DialogHeader>
            <Button className="mt-2 h-12 w-full text-base font-normal" onClick={() => onOpenChange(false)}>Done</Button>
          </>
        )}

        {step === 'chat' && confirmLeave && (
          <>
            <DialogHeader>
              <DialogTitle>Say hello before you go?</DialogTitle>
              <DialogDescription>
                {unlocked.length === 1
                  ? `${firstName(unlocked[0])} tagged you back.`
                  : `${unlocked.length} people tagged you back.`}{' '}
                A quick message today makes it much easier to meet up again.
              </DialogDescription>
            </DialogHeader>

            {unlocked.length > 1 && (
              <div className="flex justify-center -space-x-2 py-2" aria-hidden>
                {unlocked.slice(0, 5).map(p => (
                  <img key={p.id} src={p.avatar} alt="" className="h-10 w-10 rounded-full border-2 border-background object-cover" />
                ))}
              </div>
            )}
            {unlocked.length === 1 && (
              <div className="flex justify-center py-2" aria-hidden>
                <img src={unlocked[0].avatar} alt="" className="h-14 w-14 rounded-full object-cover" />
              </div>
            )}

            <div className="mt-2 flex flex-col items-center">
              {unlocked.length === 1 ? (
                <Button className="h-12 w-full text-base font-normal" onClick={() => startChat(unlocked[0])}>
                  <MessageCircle className="h-4 w-4 mr-2" />
                  Message {firstName(unlocked[0])}
                </Button>
              ) : (
                <Button className="h-12 w-full text-base font-normal" onClick={() => setConfirmLeave(false)}>
                  Choose who to message
                </Button>
              )}
              <button type="button" onClick={leaveForLater} className={secondaryLink}>Later</button>
            </div>
          </>
        )}

        {step === 'chat' && !confirmLeave && (
          <>
            <DialogHeader>
              {tagged.every(p => hasTaggedMe(p.id)) ? (
                <>
                  <DialogTitle>You tagged each other</DialogTitle>
                  <DialogDescription>Say hello while it's fresh. Only the two of you see each chat.</DialogDescription>
                </>
              ) : (
                <>
                  <DialogTitle>Start a private chat?</DialogTitle>
                  <DialogDescription>
                    Message anyone who tagged you back. The rest stay private until they tag you too.
                  </DialogDescription>
                </>
              )}
            </DialogHeader>

            <div className="space-y-2 py-2">
              {[...tagged].sort((a, b) => Number(hasTaggedMe(b.id)) - Number(hasTaggedMe(a.id))).map(p => {
                const mutual = hasTaggedMe(p.id);
                return (
                  <div key={p.id} className="flex items-center gap-3 p-2 rounded-xl border border-border">
                    <img src={p.avatar} alt={p.name} className="w-10 h-10 rounded-full object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground truncate">{p.name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {mutual ? 'Tagged you back' : 'Waiting for them to tag you'}
                      </p>
                    </div>
                    {mutual ? (
                      <Button size="sm" onClick={() => startChat(p)}>
                        <MessageCircle className="h-3.5 w-3.5 mr-1" />
                        Message
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" disabled>
                        <Lock className="h-3.5 w-3.5 mr-1" />
                        Locked
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex gap-2 mt-2">
              <Button variant="outline" className="w-full" onClick={() => requestClose(false)}>Done</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default PostEventReflectionDialog;
