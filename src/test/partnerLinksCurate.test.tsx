import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import HomePartnersList from '@/components/HomePartnersList';

const update = vi.fn((_patch: unknown) => ({ eq: async () => ({ error: null }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: async () => ({
          data: [{ id: '1', name: 'Fisga', show_on_home: true, neighbourhood: 'Bonfim', website_url: null, instagram: 'fisga.space' }],
        }),
      }),
      update,
    }),
  },
}));

describe('partner links in /curate', () => {
  it('saves a tidied link, clears an emptied one and refuses what is not a link', async () => {
    render(<HomePartnersList profiles={[]} onAddDescription={() => {}} onPictureSaved={() => {}} />);
    const leave = (label: string, value: string) => {
      const input = screen.getByLabelText(label) as HTMLInputElement;
      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);
      return input;
    };
    await screen.findByLabelText("Fisga's website");

    expect(leave("Fisga's Instagram handle", 'two words').value).toBe('fisga.space');
    leave("Fisga's Instagram handle", '@fisga.space');
    expect(update).not.toHaveBeenCalled();

    leave("Fisga's website", 'www.fisga.space/en');
    await waitFor(() => expect(update).toHaveBeenLastCalledWith({ website_url: 'https://www.fisga.space/en' }));
    leave("Fisga's Instagram handle", '');
    await waitFor(() => expect(update).toHaveBeenLastCalledWith({ instagram: null }));
  });
});
