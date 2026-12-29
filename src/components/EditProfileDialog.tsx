import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { prepareProfilePhoto } from '@/lib/profilePhoto';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ONBOARDING_INTERESTS, UserProfile, saveUserProfile, calculateAge } from '@/lib/userProfile';
import { toast } from '@/hooks/use-toast';
import { TypeaheadSelect } from '@/components/TypeaheadSelect';
import { CITIES, NATIONALITIES, cityOfNeighbourhood, neighbourhoodOptions } from '@/lib/onboardingData';
import { cleanInstagram, cleanLinkedIn, cleanWhatsApp } from '@/lib/socialLinks';

// Latest birthdate a user may select — anything after this means they are under 18.
const maxDob = (() => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 18);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

interface EditProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: UserProfile;
  onSaved: (profile: UserProfile) => void;
}

const EditProfileDialog = ({ open, onOpenChange, profile, onSaved }: EditProfileDialogProps) => {
  const [location, setLocation] = useState(profile.location);
  const [neighborhood, setNeighborhood] = useState(profile.neighborhood);
  const [nationality, setNationality] = useState(profile.nationality ?? '');
  const [dateOfBirth, setDateOfBirth] = useState(profile.dateOfBirth);
  const [interests, setInterests] = useState<string[]>(profile.interests);
  const [instagram, setInstagram] = useState(profile.social?.instagram ?? '');
  const [linkedin, setLinkedin] = useState(profile.social?.linkedin ?? '');
  const [whatsapp, setWhatsapp] = useState(profile.social?.whatsapp ?? '');
  const [photo, setPhoto] = useState(profile.photo);
  const fileRef = useRef<HTMLInputElement>(null);

  // Same as onboarding: any photo (iPhone HEIC included) becomes a small JPEG.
  const handlePhoto = async (file?: File) => {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      toast({ title: 'Photo too large', description: 'Pick an image under 25MB.', variant: 'destructive' });
      return;
    }
    try {
      setPhoto(await prepareProfilePhoto(file));
    } catch {
      toast({ title: "Couldn't read that photo", description: 'Try a JPEG or PNG photo instead.', variant: 'destructive' });
    }
  };

  useEffect(() => {
    if (open) {
      setLocation(profile.location);
      setNeighborhood(profile.neighborhood);
      setNationality(profile.nationality ?? '');
      setDateOfBirth(profile.dateOfBirth);
      setInterests(profile.interests);
      setInstagram(profile.social?.instagram ?? '');
      setLinkedin(profile.social?.linkedin ?? '');
      setWhatsapp(profile.social?.whatsapp ?? '');
      setPhoto(profile.photo);
    }
  }, [open, profile]);

  const toggleInterest = (id: string) => {
    setInterests(prev => (prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]));
  };

  const handleSave = () => {
    if (!location.trim()) {
      toast({ title: 'Location required', description: 'Please enter your city.', variant: 'destructive' });
      return;
    }
if (!dateOfBirth) {
      toast({ title: 'Date of birth required', description: 'Please enter your date of birth.', variant: 'destructive' });
      return;
    }
    if (calculateAge(dateOfBirth) < 18) {
      toast({ title: 'You must be at least 18', description: 'SYNC is for adults aged 18 and over.', variant: 'destructive' });
      return;
    }
    const updated: UserProfile = {
      ...profile,
      photo,
      location: location.trim().slice(0, 80),
      neighborhood: neighborhood.trim().slice(0, 80),
      nationality: nationality.trim().slice(0, 60),
      dateOfBirth,
      interests,
      social: {
        instagram: cleanInstagram(instagram) || undefined,
        linkedin: cleanLinkedIn(linkedin) || undefined,
        whatsapp: cleanWhatsApp(whatsapp) || undefined,
      },
    };
    saveUserProfile(updated);
    onSaved(updated);
    toast({ title: 'Profile updated', description: 'Your changes have been saved.' });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit profile</DialogTitle>
          <DialogDescription>Update your photo, location, nationality, age, interests and social links.</DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label="Change profile photo"
              className="h-20 w-20 shrink-0 overflow-hidden rounded-full border border-dashed border-border bg-muted"
            >
              {photo ? (
                <img src={photo} alt="Your profile photo" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
              ) : (
                <Camera className="mx-auto h-6 w-6 text-muted-foreground" />
              )}
            </button>
            <Button type="button" variant="link" className="h-auto px-0" onClick={() => fileRef.current?.click()}>
              Change photo
            </Button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => handlePhoto(e.target.files?.[0])} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="edit-location">City</Label>
              <TypeaheadSelect
                id="edit-location"
                value={location}
                onChange={value => {
                  setLocation(value.slice(0, 80));
                  // A neighbourhood listed under another city no longer fits.
                  const home = cityOfNeighbourhood(neighborhood);
                  if (home && home.toLowerCase() !== value.trim().toLowerCase()) setNeighborhood('');
                }}
                allowFreeText
                showChevron
                placeholder="Type or pick a city"
                options={CITIES.map(city => ({ value: city, label: city }))}
                emptyText="No matching cities"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-neighborhood">Neighbourhood</Label>
              <TypeaheadSelect
                id="edit-neighborhood"
                value={neighborhood}
                onChange={value => {
                  setNeighborhood(value.slice(0, 80));
                  const city = cityOfNeighbourhood(value);
                  if (city && city !== location) setLocation(city);
                }}
                allowFreeText
                showChevron
                placeholder="Type or pick a neighbourhood"
                {...neighbourhoodOptions(location)}
                emptyText="No matches, your typed neighbourhood will be saved"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-nationality">Nationality</Label>
            <TypeaheadSelect
              id="edit-nationality"
              value={nationality}
              onChange={setNationality}
              placeholder="Type a nationality"
              options={NATIONALITIES.map(item => ({ value: item.name, label: item.name, leading: item.flag, sub: item.country, searchText: `${item.country} ${item.code}` }))}
              emptyText="No matching nationality"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-dob">Date of birth</Label>
            <Input
              id="edit-dob"
              type="date"
              value={dateOfBirth}
              onChange={e => setDateOfBirth(e.target.value)}
max={maxDob}
            />
          </div>

          <div className="space-y-2">
            <Label>Interests</Label>
            <p className="mt-1 text-xs text-muted-foreground">
              Your connections can see these, except Religion and Spirituality.
            </p>
            <div className="flex flex-wrap gap-2">
              {ONBOARDING_INTERESTS.map(i => {
                const active = interests.includes(i.id);
                return (
                  <button
                    key={i.id}
                    type="button"
                    onClick={() => toggleInterest(i.id)}
                    className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all border ${
                      active
                        ? 'bg-primary text-primary-foreground border-primary shadow-button'
                        : 'bg-muted text-muted-foreground border-transparent hover:bg-muted/80'
                    }`}
                  >
                    <span className="mr-1">{i.icon}</span>
                    {i.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Social links: visible to the member's connections only. */}
          <div className="space-y-4 border-t border-border/60 pt-5">
            <div>
              <h3 className="text-base font-light tracking-[0.015em] text-foreground">Social links</h3>
              <p className="mt-1 text-sm text-muted-foreground">Optional. Only your connections can see them: people you met at an event who tagged you back.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-instagram">Instagram</Label>
                <Input id="edit-instagram" value={instagram} onChange={e => setInstagram(e.target.value)} placeholder="@yourhandle" maxLength={80} autoComplete="off" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-linkedin">LinkedIn</Label>
                <Input id="edit-linkedin" value={linkedin} onChange={e => setLinkedin(e.target.value)} placeholder="linkedin.com/in/yourname" maxLength={120} autoComplete="off" />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="edit-whatsapp">WhatsApp</Label>
                <Input id="edit-whatsapp" type="tel" value={whatsapp} onChange={e => setWhatsapp(e.target.value)} placeholder="+351 912 345 678" maxLength={20} autoComplete="off" />
              </div>
            </div>

          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave}>Save changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default EditProfileDialog;
