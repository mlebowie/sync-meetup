import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PartnerHostCard from '@/components/PartnerHostCard';
import { cleanHandle, cleanWebsite } from '@/lib/partnerLinks';

describe('host card pictures', () => {
  it('leaves out the logo and photo until they are added', () => {
    render(<PartnerHostCard name="Fisga" dates="1 upcoming date" />);
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows whichever has been added', () => {
    render(<PartnerHostCard name="Fisga" dates="1 upcoming date" logoUrl="/logo.png" />);
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.getByAltText('Fisga logo')).toBeInTheDocument();
  });
});

describe('host card links', () => {
  it('has a "View upcoming dates" button only when there are dates to view', () => {
    const onViewDates = vi.fn();
    const { rerender } = render(<PartnerHostCard name="Fisga" dates="No upcoming events right now" onOpen={vi.fn()} />);
    expect(screen.queryByText('View upcoming dates')).toBeNull();
    rerender(<PartnerHostCard name="Fisga" onOpen={vi.fn()} onViewDates={onViewDates} />);
    fireEvent.click(screen.getByRole('button', { name: 'View upcoming dates: Fisga' }));
    expect(onViewDates).toHaveBeenCalledOnce();
  });

  it('opens the partner from the photo as well as the name', () => {
    const onOpen = vi.fn();
    render(<PartnerHostCard name="Fisga" dates="1 upcoming date" photoUrl="/photo.jpg" onOpen={onOpen} />);
    fireEvent.click(screen.getByAltText('Fisga: the host or a gathering'));
    fireEvent.click(screen.getByRole('button', { name: 'Fisga: see their events' }));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('shows an icon for each link that has been added, opening in a new window', () => {
    const { rerender } = render(<PartnerHostCard name="Fisga" dates="1 upcoming date" />);
    expect(screen.queryByRole('link')).toBeNull();
    rerender(<PartnerHostCard name="Fisga" dates="1 upcoming date" websiteUrl="https://www.fisga.space/en" instagram="fisga.space" />);
    const links = screen.getAllByRole('link');
    expect(links.map(l => l.getAttribute('href'))).toEqual(['https://www.fisga.space/en', 'https://www.instagram.com/fisga.space/']);
    links.forEach(l => {
      expect(l).toHaveAttribute('target', '_blank');
      expect(l).toHaveAttribute('rel', 'noopener noreferrer');
    });
  });

  it('reads websites and handles however they are pasted, and refuses the rest', () => {
    expect(cleanWebsite(' healinghouse.pt ')).toBe('https://healinghouse.pt');
    expect(cleanWebsite('https://www.fisga.space/en')).toBe('https://www.fisga.space/en');
    expect(['', 'hello', 'not a site.pt', 'javascript:alert(1)', 'mailto:a@b.pt'].map(cleanWebsite)).toEqual([null, null, null, null, null]);
    expect(['@fisga.space', 'fisga.space', 'www.instagram.com/fisga.space', 'https://instagram.com/fisga.space/?hl=en'].map(cleanHandle)).toEqual(
      Array(4).fill('fisga.space'),
    );
    expect(['', 'two words'].map(cleanHandle)).toEqual([null, null]);
  });
});
