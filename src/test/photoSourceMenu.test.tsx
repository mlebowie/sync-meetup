import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PhotoSourceMenu from '@/components/PhotoSourceMenu';

vi.setConfig({ testTimeout: 20000 });

const onDevice = (touch: boolean) =>
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ matches: touch, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);

const openMenu = () => fireEvent.keyDown(screen.getByRole('button', { name: 'Take or upload a photo' }), { key: 'Enter' });

describe('adding an event photo', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks on a phone: the camera, or photos and files', () => {
    onDevice(true);
    render(<PhotoSourceMenu onPick={() => {}} />);
    const camera = vi.spyOn(screen.getByTestId('photo-camera'), 'click');
    const files = vi.spyOn(screen.getByTestId('photo-files'), 'click');
    expect(screen.getByTestId('photo-files')).not.toHaveAttribute('capture');

    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Take a photo' }));
    expect(camera).toHaveBeenCalledTimes(1);
    expect(files).not.toHaveBeenCalled();

    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Choose from photos or files' }));
    expect(files).toHaveBeenCalledTimes(1);
  });

  it('goes straight to files on a computer', () => {
    onDevice(false);
    render(<PhotoSourceMenu onPick={() => {}} />);
    const files = vi.spyOn(screen.getByTestId('photo-files'), 'click');
    fireEvent.click(screen.getByRole('button', { name: 'Upload a photo' }));
    expect(files).toHaveBeenCalledTimes(1);
  });
});
