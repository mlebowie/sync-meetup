import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';

/** One address suggestion, ready to drop into an event. */
export interface AddressPick {
  /** "Rua X 123, 4050-260 Porto" */
  address: string;
  /** The place's own name when it is a venue (a café, a park), else null. */
  name: string | null;
  lat: number;
  lng: number;
}

export interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    city?: string;
    district?: string;
    locality?: string;
    osm_key?: string;
    type?: string;
  };
}

// Greater Porto: results are biased to the centre and kept inside this box.
const PORTO = { lat: 41.1496, lon: -8.6109 };
const BBOX = '-8.80,41.05,-8.45,41.35';

/** Turns an OpenStreetMap result into an address line in the Portuguese order. */
export const formatPick = (f: PhotonFeature): AddressPick | null => {
  const p = f.properties;
  const [lng, lat] = f.geometry.coordinates;
  const town = p.city || p.locality || p.district;
  const street = p.street ? [p.street, p.housenumber].filter(Boolean).join(' ') : null;
  const place = [p.postcode, town].filter(Boolean).join(' ');
  // A venue with no street still gets a usable line: "Jardim do Morro, Vila Nova de Gaia".
  const first = street ?? p.name;
  if (!first) return null;
  const address = [first, place].filter(Boolean).join(', ');
  // Streets, towns and areas have names too; only a named place (a bar, a park) is a venue.
  const isVenue = !!p.name && !['highway', 'place', 'boundary'].includes(p.osm_key ?? '') && p.type !== 'street';
  return { address, name: isVenue ? p.name! : null, lat, lng };
};

export const searchAddresses = async (query: string, signal?: AbortSignal): Promise<AddressPick[]> => {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${PORTO.lat}&lon=${PORTO.lon}&bbox=${BBOX}&limit=6`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = (await res.json()) as { features?: PhotonFeature[] };
  const seen = new Set<string>();
  return (data.features ?? [])
    .map(formatPick)
    .filter((p): p is AddressPick => !!p && !seen.has(p.address) && !!seen.add(p.address))
    .slice(0, 5);
};

interface Props {
  value: string;
  onChange: (value: string) => void;
  onPick: (pick: AddressPick) => void;
  /** Venue name, used to suggest addresses while the address is still blank. */
  venue: string;
  placeholder?: string;
  invalid?: boolean;
}

/**
 * The Address field with suggestions from OpenStreetMap (Photon). Suggestions
 * follow what is typed; while the address is blank they come from the venue name,
 * so an event the collector left without an address gets candidates straight away.
 */
export default function AddressSuggest({ value, onChange, onPick, venue, placeholder, invalid }: Props) {
  const [results, setResults] = useState<AddressPick[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [typed, setTyped] = useState(false);
  const [loading, setLoading] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const fromVenue = !value.trim() && venue.trim().length >= 3;
  const query = typed && value.trim().length >= 3 ? value.trim() : fromVenue ? venue.trim() : '';

  useEffect(() => {
    if (!query) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const found = await searchAddresses(query, ctrl.signal);
        setResults(found);
        setActive(-1);
        if (fromVenue) setOpen(true);
      } catch {
        // Aborted or offline: no suggestions, the field still works as before.
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // fromVenue follows query; listing it would refetch for nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const pick = (p: AddressPick) => {
    onPick(p);
    setTyped(false);
    setOpen(false);
    setResults([]);
  };

  const show = open && results.length > 0;

  return (
    <div ref={box} className="relative">
      <Input
        value={value}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        className={invalid ? 'border-destructive' : undefined}
        role="combobox"
        aria-expanded={show}
        aria-autocomplete="list"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setTyped(true);
          setOpen(true);
          onChange(e.target.value);
        }}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((i) => (i + 1) % results.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => (i <= 0 ? results.length - 1 : i - 1));
          } else if (e.key === 'Enter' && active >= 0) {
            e.preventDefault();
            pick(results[active]);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {show && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 rounded-md border border-border bg-popover shadow-md overflow-hidden"
        >
          <p className="px-3 pt-2 pb-1 text-[11px] text-muted-foreground">
            {fromVenue && !typed ? `Suggested addresses for ${venue.trim()}` : 'Suggested addresses'}
          </p>
          {results.map((r, i) => (
            <button
              key={r.address}
              type="button"
              role="option"
              aria-selected={i === active}
              className={`block w-full text-left px-3 py-2 text-sm ${i === active ? 'bg-muted' : 'hover:bg-muted'}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(r)}
            >
              {r.name && <span className="block text-foreground font-medium">{r.name}</span>}
              <span className="block text-muted-foreground">{r.address}</span>
            </button>
          ))}
          <p className="px-3 py-1.5 text-[10px] text-muted-foreground border-t border-border">
            Addresses from OpenStreetMap. Check them against the event page.
          </p>
        </div>
      )}
      {loading && !show && query && <span className="sr-only">Looking up addresses</span>}
    </div>
  );
}
