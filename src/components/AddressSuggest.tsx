import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';

/** One address suggestion, ready to drop into an event. */
export interface AddressPick {
  /** "Rua X 123, 4050-260 Porto" */
  address: string;
  /** The place's own name when it is a venue (a café, a park), else null. */
  name: string | null;
  /** Missing when only the street was found, so the point would not be the venue. */
  lat?: number;
  lng?: number;
  /** The street or place line and the postcode and town, kept to add a typed house number. */
  line: string;
  place: string;
  /** A street rather than a building or venue. */
  isStreet?: boolean;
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
  return { address, name: isVenue ? p.name! : null, lat, lng, line: first, place, isStreet: p.type === 'street' };
};

// Words that say what kind of street it is, or that it is in Porto, carry no meaning for matching.
const STOP = new Set(['rua', 'r', 'de', 'da', 'do', 'das', 'dos', 'e', 'avenida', 'av', 'praca', 'pc', 'travessa', 'tv', 'largo', 'lg', 'alameda', 'estrada', 'porto', 'portugal']);

/** The meaningful words of a street or place name, without accents or house numbers. */
export const coreWords = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !STOP.has(w) && !/^\d+[a-z]?$/.test(w));

/** True when every typed word starts a word of the candidate ("cedof" matches "Rua de Cedofeita"). */
export const matchesWords = (typed: string[], candidate: string) => {
  const words = coreWords(candidate);
  return typed.every((t) => words.some((w) => w.startsWith(t)));
};

/** "Rua de Cedofeita 6, Porto" → street "Rua de Cedofeita", number "6". */
export const splitNumber = (q: string): { street: string; number: string | null } => {
  const m = q.trim().match(/^(.*?[^\d\s,])[\s,]+(\d+[a-zA-Z]?)(?:\s*[,-].*)?$/);
  return m ? { street: m[1].trim(), number: m[2] } : { street: q.trim(), number: null };
};

const photon = async (q: string, signal?: AbortSignal) => {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${PORTO.lat}&lon=${PORTO.lon}&bbox=${BBOX}&limit=8`;
  const res = await fetch(url, { signal });
  // Busy or down: an error, so the field shows nothing rather than "No match".
  if (!res.ok) throw new Error(`Address lookup failed (${res.status})`);
  const data = (await res.json()) as { features?: PhotonFeature[] };
  return (data.features ?? []).map(formatPick).filter((p): p is AddressPick => !!p);
};

const unique = (picks: AddressPick[]) => {
  const seen = new Set<string>();
  return picks.filter((p) => !seen.has(p.address) && !!seen.add(p.address));
};

/**
 * Suggestions for a typed address or a venue name. Typed addresses only keep results on the
 * street that was typed: OpenStreetMap otherwise offers any street with the same house number.
 * When that number isn't mapped, the street itself is offered with the typed number, without
 * coordinates.
 */
export const searchAddresses = async (query: string, fromVenue: boolean, signal?: AbortSignal): Promise<AddressPick[]> => {
  const found = await photon(query, signal);
  if (fromVenue) return unique(found).slice(0, 5);
  const { street, number } = splitNumber(query);
  const words = coreWords(street);
  if (!words.length) return [];
  const onStreet = found.filter((p) => matchesWords(words, `${p.name ?? ''} ${p.address}`));
  const exact = number ? onStreet.filter((p) => coreWordsWithNumbers(p.line).includes(number.toLowerCase())) : onStreet;
  if (!number || exact.length) return unique(exact.length ? [...exact, ...onStreet] : onStreet).slice(0, 5);
  // The number isn't mapped: offer the matching streets with the typed number added.
  const streets = (await photon(street, signal))
    .filter((p) => p.isStreet && matchesWords(words, p.line));
  const seenStreet = new Set<string>();
  const withNumber = streets
    .filter((p) => {
      const key = `${p.line}|${p.place.replace(/^[\d-]+\s*/, '')}`;
      return !seenStreet.has(key) && !!seenStreet.add(key);
    })
    .map((p) => ({ ...p, address: [`${p.line} ${number}`, p.place].filter(Boolean).join(', '), line: `${p.line} ${number}`, lat: undefined, lng: undefined }));
  return unique([...withNumber, ...onStreet]).slice(0, 5);
};

const coreWordsWithNumbers = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/);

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
  // A typed search finished with no results: say so instead of showing nothing.
  const [searched, setSearched] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const fromVenue = !value.trim() && venue.trim().length >= 3;
  const query = typed && value.trim().length >= 3 ? value.trim() : fromVenue ? venue.trim() : '';

  useEffect(() => {
    setSearched(false);
    if (!query) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const found = await searchAddresses(query, fromVenue, ctrl.signal);
        setSearched(true);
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
  const none = open && typed && searched && !loading && !!query && results.length === 0;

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
          className="absolute left-0 right-0 top-full z-50 mt-1 rounded-md border border-border bg-popover shadow-md overflow-hidden"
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
      {none && (
        <p className="absolute left-0 right-0 top-full z-50 mt-1 rounded-md border border-border bg-popover shadow-md px-3 py-2 text-xs text-muted-foreground">
          No match on OpenStreetMap. Type the full address from the event page.
        </p>
      )}
      {loading && !show && query && <span className="sr-only">Looking up addresses</span>}
    </div>
  );
}
