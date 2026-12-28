import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import EditProfileDialog from '@/components/EditProfileDialog';
import type { UserProfile } from '@/lib/userProfile';

// Signed up through the standard sign-up page, which leaves nationality blank.
const profile: UserProfile = {
  firstName: 'Test', lastName: '', email: 't@example.com', dateOfBirth: '1990-05-01',
  location: 'Porto', neighborhood: '', nationality: '', interests: [],
};

// Opens the whole profile form and types into it: slow when the full suite runs at once.
vi.setConfig({ testTimeout: 20000 });

describe('Edit profile nationality', () => {
  it('lets a user without a nationality add one, found without accents', () => {
    const onSaved = vi.fn();
    render(<EditProfileDialog open onOpenChange={() => {}} profile={profile} onSaved={onSaved} />);
    const input = screen.getByPlaceholderText('Type a nationality');
    fireEvent.click(input);
    fireEvent.change(input, { target: { value: 'sao tome' } });
    fireEvent.click(screen.getByText('São Toméan'));
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ nationality: 'São Toméan' }));
  });

  it('saving without a nationality is still allowed', () => {
    const onSaved = vi.fn();
    render(<EditProfileDialog open onOpenChange={() => {}} profile={profile} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ nationality: '' }));
  });
});
