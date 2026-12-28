import { ChangeEvent, useRef } from 'react';
import { Camera, FolderOpen, ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

interface Props {
  onPick: (e: ChangeEvent<HTMLInputElement>) => void;
  /** The small "Change" button on a photo already chosen, instead of the empty box. */
  change?: boolean;
}

/** Phones and tablets can open their camera from a web page; computers only offer files. */
const hasCameraApp = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

/**
 * Asks where a photo comes from: the camera, or the phone's photos, files and cloud storage.
 * On a computer there is only the second, so it opens straight away.
 */
const PhotoSourceMenu = ({ onPick, change }: Props) => {
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const withCamera = hasCameraApp();
  const openFiles = () => files.current?.click();

  const trigger = change ? (
    <Button variant="outline" size="sm" className="absolute bottom-2 right-2 bg-background/90" onClick={withCamera ? undefined : openFiles}>
      Change
    </Button>
  ) : (
    <button
      type="button"
      onClick={withCamera ? undefined : openFiles}
      className="w-full h-40 rounded-xl border-2 border-dashed border-border flex flex-col items-center justify-center gap-2 text-muted-foreground hover:bg-secondary transition"
    >
      <span className="flex items-center gap-2">
        {withCamera && <Camera className="h-5 w-5" />}
        <ImagePlus className="h-5 w-5" />
      </span>
      <span className="text-sm font-medium">{withCamera ? 'Take or upload a photo' : 'Upload a photo'}</span>
    </button>
  );

  return (
    <>
      {/* "capture" opens the camera at once, so only the camera choice has it. */}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} data-testid="photo-camera" />
      <input ref={files} type="file" accept="image/*" className="hidden" onChange={onPick} data-testid="photo-files" />
      {withCamera ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          <DropdownMenuContent align={change ? 'end' : 'center'} className="rounded-xl">
            <DropdownMenuItem className="min-h-11 gap-3 px-3" onSelect={() => camera.current?.click()}>
              <Camera className="h-4 w-4" />
              Take a photo
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-11 gap-3 px-3" onSelect={openFiles}>
              <FolderOpen className="h-4 w-4" />
              Choose from photos or files
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        trigger
      )}
    </>
  );
};

export default PhotoSourceMenu;
