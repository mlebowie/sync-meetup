import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

/** "Founding member no. 12": shown on the profile for the first 100 members, who help test SYNC. */
const FoundingMemberBadge = () => {
  const [number, setNumber] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data } = await supabase.auth.getSession();
      const id = data.session?.user.id;
      if (!id) return;
      const { data: row } = await supabase.from('profiles').select('founding_member_no').eq('id', id).maybeSingle();
      if (!cancelled) setNumber(row?.founding_member_no ?? null);
    };
    load();
    // A profile saved to the account just now gets its number then.
    window.addEventListener('sync:profile-changed', load);
    return () => {
      cancelled = true;
      window.removeEventListener('sync:profile-changed', load);
    };
  }, []);

  if (number === null) return null;

  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-[#C1694F]/40 bg-[#C1694F]/10 px-2.5 py-0.5 text-xs font-medium text-[#974B35]"
      title="One of the first 100 members helping to test SYNC"
    >
      <Star className="h-3 w-3 fill-current" />
      Founding member no. {number}
    </span>
  );
};

export default FoundingMemberBadge;
