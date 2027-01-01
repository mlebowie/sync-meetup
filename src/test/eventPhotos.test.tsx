import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const EV = '11111111-1111-1111-1111-111111111111';
const ME = 'aaaaaaaa-1111-1111-1111-111111111111';
const ANA = 'bbbbbbbb-1111-1111-1111-111111111111';
const api = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], uploaded: [] as string[], removed: [] as string[], refuse: false, userId: null as string | null, asked: [] as string[][] }));

vi.mock('@/integrations/supabase/client', () => {
  const done = (error: unknown = null, data: unknown = []) => Promise.resolve({ data, error });
  const denied = { message: 'new row violates row-level security policy' };
  return {
    supabase: {
      rpc: (_: string, a: { p_event_ids: string[] }) => { api.asked.push(a.p_event_ids); return done(null, api.rows); },
      storage: { from: () => ({
        createSignedUrls: (paths: string[]) => done(null, paths.map(path => ({ path, signedUrl: `https://files.test/${path}` }))),
        upload: (path: string) => { api.uploaded.push(path); return done(); },
        remove: (paths: string[]) => { api.removed.push(...paths); return done(); },
      }) },
      from: (table: string) => ({
        insert: (row: { path: string; event_id: string; caption: string | null }) => {
          if (api.refuse) return done(denied);
          if (table === 'event_photos') api.rows.push({ id: 'new', user_id: api.userId, first_name: 'Me', avatar_url: null, likes: 0, liked_by_me: false, created_at: '2026-12-31', ...row });
          return done();
        },
        delete: () => ({ eq: (_: string, id: string) => ({
          select: () => { const hit = api.rows.filter(r => r.id === id); api.rows = api.rows.filter(r => r.id !== id); return done(null, hit); },
          eq: () => done(),
        }) }),
      }),
    },
  };
});
vi.mock('@/lib/connectionsDb', async importOriginal => {
  const state = () => ({ userId: api.userId, attendance: new Map([[EV, { confirmed: true }], ['not-confirmed', { confirmed: false }]]) });
  return { ...(await importOriginal<typeof import('@/lib/connectionsDb')>()), useConnectionsDb: state, getConnectionsDb: state };
});

import { EventMediaProvider, useEventMedia } from '@/context/EventMediaContext';
import EventPhotoCarousel from '@/components/EventPhotoCarousel';
import { NOT_ALLOWED } from '@/lib/eventPhotos';

let result: string | null | undefined;
const Add = () => {
  const { addPhoto } = useEventMedia();
  return <button onClick={() => void addPhoto({ eventId: EV, url: 'data:image/jpeg;base64,/9j/', ownerId: 'me', ownerName: 'You' }).then(r => { result = r; })}>add</button>;
};
const show = () => render(<EventMediaProvider><Add /><EventPhotoCarousel eventId={EV} fallbackUrl="/event.jpg" alt="Yin Yoga" /></EventMediaProvider>);

describe('photos shared with the people who went', () => {
  beforeEach(() => {
    localStorage.clear();
    result = undefined;
    vi.stubGlobal('fetch', vi.fn(async () => ({ blob: async () => new Blob(['x']) })));
    Object.assign(api, { rows: [], uploaded: [], removed: [], refuse: false, userId: ME, asked: [] });
  });

  it("shows another attendee's photo, asking only about events you confirmed", async () => {
    api.rows = [{ id: 'p1', event_id: EV, user_id: ANA, first_name: 'Ana', avatar_url: null, path: `${EV}/${ANA}/a.jpg`, caption: 'Us', likes: 2, liked_by_me: false, created_at: '2026-12-31' }];
    show();
    expect(await screen.findByText('Photo by Ana')).toBeInTheDocument();
    expect(api.asked).toEqual([[EV]]);
    fireEvent.click(screen.getByRole('button', { name: 'Like photo' }));
    expect(screen.getByRole('button', { name: 'Unlike photo' })).toHaveTextContent('3');
    fireEvent.click(screen.getByAltText('Us'));
    expect(await screen.findAllByText('Photo by Ana')).toHaveLength(2);
    expect(screen.queryByText('Remove photo')).toBeNull();
  });

  it('shares yours from your own folder, and lets you take it down', async () => {
    show();
    fireEvent.click(screen.getByText('add'));
    expect(await screen.findByText('Photo by you')).toBeInTheDocument();
    expect(result).toBeNull();
    expect(api.uploaded[0]).toMatch(new RegExp(`^${EV}/${ME}/[0-9a-f-]+\\.jpg$`));
    expect(JSON.parse(localStorage.getItem('sync.eventPhotos.v1')!)).toEqual([]);
    fireEvent.click(screen.getByAltText('Yin Yoga'));
    fireEvent.click(await screen.findByText('Remove photo'));
    await waitFor(() => expect(screen.queryByText('Photo by you')).toBeNull());
    expect(api.removed).toEqual(api.uploaded);
  });

  it('says why when you may not share, and leaves no file behind', async () => {
    api.refuse = true;
    show();
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(result).toBe(NOT_ALLOWED));
    expect(api.removed).toEqual(api.uploaded);
    expect(screen.queryByText('Photo by you')).toBeNull();
  });

  it('keeps it on this device when signed out', async () => {
    api.userId = null;
    show();
    fireEvent.click(screen.getByText('add'));
    expect(await screen.findByText('Photo by You')).toBeInTheDocument();
    expect(api.uploaded).toEqual([]);
  });
});
