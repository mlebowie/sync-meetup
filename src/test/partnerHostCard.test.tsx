import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PartnerHostCard from '@/components/PartnerHostCard';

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
