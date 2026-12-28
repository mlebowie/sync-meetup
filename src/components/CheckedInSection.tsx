import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnectionsDb } from '@/lib/connectionsDb';
import { fetchMyCheckins, formatDay, formatTime, MyCheckin } from '@/lib/checkin';

/**
 * Calendar: events you checked in at live, while you can still connect with people from them
 * (until 72 hours after the event ends). Each one goes back to its "Who's here" page.
 */
const CheckedInSection = () => {
  const db = useConnectionsDb();
  const confirmedIds = useMemo(
    () => [...db.attendance.entries()].filter(([, a]) => a.confirmed).map(([id]) => id),
    [db.attendance],
  );
  const key = confirmedIds.join(',');
  const [checkins, setCheckins] = useState<MyCheckin[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetchMyCheckins(confirmedIds).then((list) => {
      if (!cancelled) setCheckins(list);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!checkins.length) return null;

  return (
    <section className="mb-10" aria-labelledby="checked-in">
      <h2 id="checked-in" className="mb-4 text-xl font-light tracking-[0.015em]">
        Checked in
      </h2>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {checkins.map((c) => (
          <li key={c.eventId} className="flex flex-col gap-3 rounded-[20px] bg-event-card p-5 shadow-card">
            <div>
              <p className="text-[19px] font-bold leading-6 text-primary-text">{c.title}</p>
              <p className="mt-1 text-sm text-[#586A66]">
                {formatDay(c.startsAt)} · {formatTime(c.startsAt)}
                {c.venueName ? ` · ${c.venueName}` : ''}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                You can connect with people from this event until {formatDay(c.connectUntil)}, {formatTime(c.connectUntil)}.
              </p>
            </div>
            <Link
              to={`/checkin/${c.code}`}
              className="flex h-12 items-center justify-center rounded-full bg-primary px-6 text-base font-bold text-primary-foreground hover:bg-primary-hover"
            >
              See who’s here
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default CheckedInSection;
