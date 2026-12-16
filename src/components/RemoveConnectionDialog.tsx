import { useState } from 'react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { removeConnectionDb } from '@/lib/connectionsDb';
import { useToast } from '@/hooks/use-toast';

interface Props {
  personId: string;
  firstName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after the connection is gone (e.g. to close the profile it was opened from). */
  onRemoved?: () => void;
}

/**
 * "Remove connection", for connections that didn't go well. Asks whether to keep the two apart
 * at future events too. The other person is never told.
 */
const RemoveConnectionDialog = ({ personId, firstName, open, onOpenChange, onRemoved }: Props) => {
  const { toast } = useToast();
  const [noRematch, setNoRematch] = useState(false);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    const error = await removeConnectionDb(personId, noRematch);
    setBusy(false);
    if (error) {
      toast({ title: "Couldn't remove this connection", description: error, variant: 'destructive' });
      return;
    }
    onOpenChange(false);
    setNoRematch(false);
    toast({
      title: `${firstName} is no longer a connection`,
      description: noRematch ? "You won't be matched at future events." : undefined,
    });
    onRemoved?.();
  };

  return (
    <AlertDialog open={open} onOpenChange={o => { if (!busy) onOpenChange(o); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {firstName} from your connections?</AlertDialogTitle>
          <AlertDialogDescription>
            Your chat with {firstName} will close and its messages will be deleted for both of you.
            {' '}{firstName} won't be told.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <label htmlFor="no-rematch" className="flex items-start gap-3 rounded-xl border bg-secondary/30 p-3 cursor-pointer">
          <Checkbox
            id="no-rematch"
            checked={noRematch}
            onCheckedChange={v => setNoRematch(v === true)}
            className="mt-0.5"
          />
          <span className="text-sm">
            <span className="font-medium text-foreground">Don't match me with {firstName} at future events</span>
            <span className="block text-muted-foreground mt-0.5">
              You won't see each other in tag lists or who's going, and SYNC won't pair you at matched events.
              You can change this later in Connections.
            </span>
          </span>
        </label>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Keep connection</AlertDialogCancel>
          <Button
            type="button"
            onClick={remove}
            disabled={busy}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {busy ? 'Removing…' : 'Remove connection'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default RemoveConnectionDialog;
