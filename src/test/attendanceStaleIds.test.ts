import { describe, it, expect, beforeEach, vi } from 'vitest';

// Inserts into attendance answer with whatever error the test sets.
const db: { insertError: { code: string } | null; inserts: number } = { insertError: null, inserts: 0 };

vi.mock('@/integrations/supabase/client', () => {
  const empty = { data: [], error: null };
  const query = (): Record<string, unknown> => {
    const q: Record<string, unknown> = {
      select: () => q,
      eq: () => q,
      in: () => q,
      then: (resolve: (v: typeof empty) => unknown) => resolve(empty),
      insert: async () => { db.inserts += 1; return { error: db.insertError }; },
    };
    return q;
  };
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      from: () => query(),
      rpc: async () => empty,
      channel: () => channel,
      removeChannel: () => undefined,
    },
  };
});

import { __resetConnectionsDb, getConnectionsDb, registerAttendanceDb, startConnectionsDb } from '@/lib/connectionsDb';

const EVENT = '3ba7003e-2e2b-4215-b20f-6f13f4819e1f';

describe('saving a registration', () => {
  beforeEach(async () => {
    __resetConnectionsDb();
    db.insertError = null;
    db.inserts = 0;
    await startConnectionsDb('11111111-1111-4111-8111-111111111111');
  });

  it('keeps a registration the database saved', async () => {
    expect(await registerAttendanceDb(EVENT)).toBeUndefined();
    expect(getConnectionsDb().attendance.has(EVENT)).toBe(true);
  });

  it('treats "already registered" as saved', async () => {
    db.insertError = { code: '23505' };
    expect(await registerAttendanceDb(EVENT)).toBeUndefined();
    expect(getConnectionsDb().attendance.has(EVENT)).toBe(true);
  });

  it('reports an event that no longer exists, and forgets it', async () => {
    db.insertError = { code: '23503' };
    expect(await registerAttendanceDb(EVENT)).toBe('gone');
    expect(getConnectionsDb().attendance.has(EVENT)).toBe(false);
    expect(db.inserts).toBe(1);
  });
});
