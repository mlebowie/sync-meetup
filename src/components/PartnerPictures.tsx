import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { OrganizerPicture, OrganizerProfile, saveOrganizerPicture } from '@/lib/organizerProfiles';
import { photoProblem, UnreadablePhotoError } from '@/lib/profilePhoto';

interface Props {
  name: string;
  profile?: OrganizerProfile;
  onSaved: () => void;
  /** Just the round picture shown beside their name on events (it is their logo). */
  profileOnly?: boolean;
}

/** A partner's logo and photo for their host card on the home page. Either can stay empty. */
export default function PartnerPictures({ name, profile, onSaved, profileOnly = false }: Props) {
  const LABEL: Record<OrganizerPicture, string> = { logo: profileOnly ? 'profile picture' : 'logo', photo: 'photo' };
  const { toast } = useToast();
  const inputs = useRef<Record<OrganizerPicture, HTMLInputElement | null>>({ logo: null, photo: null });
  const [busy, setBusy] = useState<OrganizerPicture | null>(null);

  const save = async (kind: OrganizerPicture, file: File | null) => {
    setBusy(kind);
    try {
      await saveOrganizerPicture(name, kind, file, profile);
      toast({
        title: file ? `${name}'s ${LABEL[kind]} is saved` : `${name}'s ${LABEL[kind]} removed`,
      });
      onSaved();
    } catch (e) {
      toast({
        title: `Could not save the ${LABEL[kind]}`,
        description: e instanceof UnreadablePhotoError ? photoProblem(e).description : (e as Error).message,
      });
    }
    setBusy(null);
  };

  return (
    <div className="flex w-full flex-wrap gap-x-6 gap-y-2 -my-1">
      {(profileOnly ? (['logo'] as const) : (['logo', 'photo'] as const)).map((kind) => {
        const url = kind === 'logo' ? profile?.logo_url : profile?.photo_url;
        return (
          <div key={kind} className={`flex items-center gap-1 ${kind === 'logo' && !url ? '-ml-3' : ''}`}>
            {url && (
              <img
                src={url}
                alt={`${name} ${LABEL[kind]}`}
                className={`mr-1 h-10 object-cover ${kind === 'logo' ? 'w-10 rounded-full bg-event-card' : 'w-16 rounded-md'}`}
              />
            )}
            <input
              ref={(el) => (inputs.current[kind] = el)}
              type="file"
              accept="image/*,.heic,.heif"
              className="hidden"
              aria-label={`Choose a ${LABEL[kind]} for ${name}`}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) save(kind, file);
              }}
            />
            <Button
              size="sm"
              variant="ghost"
              disabled={!!busy}
              aria-label={`${url ? 'Change' : 'Add'} ${LABEL[kind]} for ${name}`}
              onClick={() => inputs.current[kind]?.click()}
            >
              {busy === kind ? 'Saving…' : `${url ? 'Change' : 'Add'} ${LABEL[kind]}`}
            </Button>
            {url && (
              <Button
                size="sm"
                variant="ghost"
                disabled={!!busy}
                aria-label={`Remove ${LABEL[kind]} for ${name}`}
                onClick={() => save(kind, null)}
              >
                Remove
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
