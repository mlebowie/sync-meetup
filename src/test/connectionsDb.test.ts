import { describe, expect, it, beforeEach } from 'vitest';
import { __resetConnectionsDb, findPerson, getConnectionsDb, isDbId, toPerson } from '@/lib/connectionsDb';

describe('connectionsDb', () => {
  beforeEach(() => __resetConnectionsDb());

  it('treats only uuids as database ids', () => {
    expect(isDbId('8ad43fcb-1636-48e8-81cb-8a30c8cda12d')).toBe(true);
    expect(isDbId('7')).toBe(false);
    expect(isDbId('test-demo-brunch')).toBe(false);
    expect(isDbId(null)).toBe(false);
  });

  it('builds a person with a fallback name and an initial when there is no photo', () => {
    const p = toPerson('8ad43fcb-1636-48e8-81cb-8a30c8cda12d', 'Ana', null);
    expect(p.name).toBe('Ana');
    expect(p.avatar.startsWith('data:image/svg+xml')).toBe(true);
    expect(toPerson('x', '  ', 'https://x/y.jpg')).toMatchObject({ name: 'SYNC member', avatar: 'https://x/y.jpg' });
  });

  it('finds sample people but nobody unknown', () => {
    expect(findPerson('1')?.id).toBe('1');
    expect(findPerson('8ad43fcb-1636-48e8-81cb-8a30c8cda12d')).toBeNull();
    expect(findPerson(null)).toBeNull();
  });

  it('starts signed out and empty', () => {
    const s = getConnectionsDb();
    expect(s.userId).toBeNull();
    expect(s.connections.size).toBe(0);
    expect(s.toTag).toEqual([]);
  });
});
