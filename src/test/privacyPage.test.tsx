import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Privacy, { PRIVACY_EMAIL } from '@/pages/Privacy';

describe('Privacy policy page', () => {
  it('shows the policy with a working contact email and no drafting notes', () => {
    render(<MemoryRouter><Privacy /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your rights' })).toBeInTheDocument();
    for (const a of screen.getAllByRole('link', { name: PRIVACY_EMAIL })) {
      expect(a).toHaveAttribute('href', `mailto:${PRIVACY_EMAIL}`);
    }
    expect(screen.queryByText(/Before linking it from the app/)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/—|!/);
  });
});
