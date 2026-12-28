import { describe, expect, it } from 'vitest';
import { getConnectionNote, lastMetAt, metOn, noteHint, setConnectionNote } from '@/lib/connectionNotes';

describe('connection notes', () => {
  it('keeps one note per person, up to 140 characters', () => {
    setConnectionNote('7', 'salsa, from Berlin');
    expect(getConnectionNote('7')).toBe('salsa, from Berlin');
    setConnectionNote('7', 'x'.repeat(200));
    expect(getConnectionNote('7')).toHaveLength(140);
  });
});

describe('noteHint', () => {
  it('asks something personal, and the same thing each time for one person', () => {
    expect(noteHint('7', 'Rui')).toBe('What do you remember Rui for?');
    expect(noteHint('8', 'Ana')).toBe('What did you and Ana talk about?');
    expect(noteHint('7', 'Rui')).toBe(noteHint('7', 'Rui'));
  });
});

describe('lastMetAt', () => {
  const day = (d: number) => new Date(2026, 10, d);
  it('picks the most recent event you were both at, from tags or past events', () => {
    const tags = [{ participantId: '7', eventId: 'a', eventTitle: 'Sunday Brunch Club', taggedAt: day(20) }];
    const history = [{ eventId: 'b', title: 'Salsa Night', date: day(25), category: 'Dance', coAttendeeIds: ['7', '9'] }];
    expect(lastMetAt('7', tags, history)?.title).toBe('Salsa Night');
    expect(lastMetAt('9', tags, history)?.title).toBe('Salsa Night');
    expect(lastMetAt('1', tags, history)).toBeNull();
  });

  it('gives the date of the event, not of the tag', () => {
    const tags = [{ participantId: '7', eventId: 'a', eventTitle: 'Sunday Brunch Club', taggedAt: day(20) }];
    const past = [{ eventId: 'a', title: 'Sunday Brunch Club', date: day(18), category: 'Dining & cooking', coAttendeeIds: [] }];
    expect(lastMetAt('7', tags, past)?.date).toEqual(day(18));
    expect(lastMetAt('7', tags, [], new Map([['a', { date: day(17) }]]))?.date).toEqual(day(17));
    expect(lastMetAt('7', tags, [])?.date).toEqual(day(20));
  });

  it('adds the year only when it is not this year', () => {
    expect(metOn(day(20), new Date(2026, 11, 1))).toBe('20 Nov');
    expect(metOn(day(20), new Date(2027, 0, 5))).toBe('20 Nov 2026');
  });
});
