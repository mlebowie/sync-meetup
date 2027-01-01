import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ShareStoryDialog from '@/components/ShareStoryDialog';
import { fitLine, storyBackgroundUrl, storyLines, titleLines } from '@/lib/storyPicture';
import { Event } from '@/types/event';

const toast = vi.fn();
const makeStoryPicture = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/storyPicture', async original => ({
  ...(await original<typeof import('@/lib/storyPicture')>()),
  makeStoryPicture: (...args: unknown[]) => makeStoryPicture(...args),
}));

const event = {
  id: 'e1',
  title: 'Slow Down & Read: Silent Reading Social',
  date: new Date(2027, 0, 5, 10),
  time: '10:00',
  endsAt: new Date(2027, 0, 5, 12),
  location: 'LOOK.Sharp Cafe, R. de Cimo de Vila 41, 4000-169 Porto',
  imageUrl: 'https://x/a.png',
  priceLabel: '€3',
} as unknown as Event;
const width = (t: string) => t.length * 10;

describe('story words', () => {
  it('gives the day, time, place and price', () => {
    expect(storyLines(event)).toEqual({ when: 'Tue 5 Jan · 10:00–12:00', where: 'LOOK.Sharp Cafe · €3' });
    expect(storyLines({ ...event, time: '6pm', endsAt: undefined, endDate: new Date(2027, 0, 8), venueName: 'Maus Hábitos', priceLabel: undefined }))
      .toEqual({ when: '5 Jan – 8 Jan · 18:00', where: 'Maus Hábitos' });
  });

  it('wraps titles evenly and cuts what does not fit', () => {
    expect(titleLines(event.title, 300, 2, width)).toEqual(['Slow Down & Read:', 'Silent Reading Social']);
    const long = titleLines('one two three four five six seven eight', 100, 2, width);
    expect(long).toHaveLength(2);
    expect(long[1].endsWith('…')).toBe(true);
    expect(fitLine('abcdefghijkl', 60, width)).toBe('abcde…');
  });

  it('asks for a new picture when the photo changes', () => {
    expect(storyBackgroundUrl(event)).not.toBe(storyBackgroundUrl({ ...event, imageUrl: 'https://x/b.png' }));
  });
});

describe('share to story', () => {
  const file = new File(['x'], 'sync-event-story.jpg', { type: 'image/jpeg' });
  const share = vi.fn();
  const writeText = vi.fn();
  const phone = (touch: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: touch, addEventListener() {}, removeEventListener() {} }));

  beforeEach(() => {
    vi.clearAllMocks();
    makeStoryPicture.mockResolvedValue(file);
    share.mockResolvedValue(undefined);
    writeText.mockResolvedValue(undefined);
    Object.assign(navigator, { share, canShare: () => true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    URL.createObjectURL = () => 'blob:story';
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.unstubAllGlobals());

  const show = () => render(<ShareStoryDialog event={event} open onOpenChange={vi.fn()} />);

  it('hands the picture to the phone and copies the event link', async () => {
    phone(true);
    show();
    await screen.findByRole('img');
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }));
    expect(share).toHaveBeenCalledWith({ files: [file] });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/?event=e1`);
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Event link copied' })));
  });

  it('says so when the link could not be copied', async () => {
    phone(true);
    writeText.mockRejectedValue(new Error('not allowed'));
    show();
    await screen.findByRole('img');
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't copy the event link" })));
  });

  it('says nothing when the share menu is closed', async () => {
    phone(true);
    share.mockRejectedValue(new DOMException('', 'AbortError'));
    show();
    await screen.findByRole('img');
    fireEvent.click(screen.getByRole('button', { name: 'Share picture' }));
    await Promise.resolve();
    expect(toast).not.toHaveBeenCalled();
  });

  it('saves the picture on a computer', async () => {
    phone(false);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Save picture' }));
    expect(click).toHaveBeenCalledOnce();
    expect(share).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it("explains pressing and holding in Instagram's own browser", async () => {
    phone(true);
    Object.assign(navigator, { canShare: undefined });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Copy event link' }));
    expect(screen.getByText(/Press and hold the picture/)).toBeTruthy();
    expect(writeText).toHaveBeenCalledOnce();
    expect(share).not.toHaveBeenCalled();
  });

  it('offers another try when the picture fails', async () => {
    phone(true);
    makeStoryPicture.mockRejectedValueOnce(new Error('offline'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('img')).toBeTruthy();
  });
});
