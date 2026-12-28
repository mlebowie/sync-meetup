import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { cleanHandle, cleanWebsite } from '@/lib/partnerLinks';

type Links = { website_url?: string | null; instagram?: string | null };

interface Props extends Links {
  name: string;
  onSave: (patch: Links) => void;
}

/** An organiser's website and Instagram in /curate. Each saves when its field is left; one that can't be read goes back to what it was. */
export default function OrganizerLinkFields({ name, website_url, instagram, onSave }: Props) {
  const { toast } = useToast();

  const save = (field: keyof Links, saved: string | null, input: HTMLInputElement) => {
    const next = field === 'instagram' ? cleanHandle(input.value) : cleanWebsite(input.value);
    if (input.value.trim() && !next) {
      toast({
        title: field === 'instagram' ? "That doesn't look like an Instagram handle" : "That doesn't look like a website",
        description: field === 'instagram' ? 'Try something like healinghouse.pt or @healinghouse.pt.' : 'Try something like healinghouse.pt.',
      });
      input.value = saved ?? '';
      return;
    }
    input.value = next ?? '';
    if (next !== saved) onSave({ [field]: next });
  };

  return (
    <div className="flex w-full flex-col gap-2 sm:flex-row">
      <Input
        key={`w-${website_url ?? ''}`}
        className="h-9"
        inputMode="url"
        aria-label={`${name}'s website`}
        placeholder="Website"
        maxLength={300}
        defaultValue={website_url ?? ''}
        onBlur={(e) => save('website_url', website_url ?? null, e.target)}
      />
      <Input
        key={`i-${instagram ?? ''}`}
        className="h-9"
        autoCapitalize="none"
        aria-label={`${name}'s Instagram handle`}
        placeholder="Instagram handle"
        maxLength={100}
        defaultValue={instagram ?? ''}
        onBlur={(e) => save('instagram', instagram ?? null, e.target)}
      />
    </div>
  );
}
