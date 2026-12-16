import { useState } from 'react';
import { MailCheck } from 'lucide-react';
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
import { requestAccountDeletion } from '@/lib/deleteAccount';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * First of two confirmations. Nothing is deleted here: it emails a link, and the account is only
 * deleted after the member opens it and confirms again (/delete-account).
 */
const DeleteAccountDialog = ({ open, onOpenChange }: Props) => {
  const [stage, setStage] = useState<'ask' | 'sending' | 'sent'>('ask');
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const close = (o: boolean) => {
    if (stage === 'sending') return;
    onOpenChange(o);
    if (!o) {
      setStage('ask');
      setError(null);
    }
  };

  const send = async () => {
    setStage('sending');
    setError(null);
    const r = await requestAccountDeletion();
    if (r.error) {
      setError(r.error);
      setStage('ask');
      return;
    }
    setSentTo(r.email ?? '');
    setStage('sent');
  };

  return (
    <AlertDialog open={open} onOpenChange={close}>
      <AlertDialogContent>
        {stage === 'sent' ? (
          <>
            <AlertDialogHeader>
              <MailCheck className="h-8 w-8 text-primary mx-auto sm:mx-0" />
              <AlertDialogTitle>Check your email</AlertDialogTitle>
              <AlertDialogDescription>
                We sent a link to <strong>{sentTo || 'your email address'}</strong>. Open it and confirm to delete your
                account. The link works for 24 hours. Until then, nothing changes.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Close</AlertDialogCancel>
            </AlertDialogFooter>
          </>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete your SYNC account?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2 text-sm text-muted-foreground">
                  <p>This permanently deletes your profile, connections and chats, tags and the events you registered for. It can't be undone.</p>
                  <p>To make sure it's you, we'll email you a link to confirm.</p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={stage === 'sending'}>Keep my account</AlertDialogCancel>
              <Button
                type="button"
                onClick={send}
                disabled={stage === 'sending'}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {stage === 'sending' ? 'Sending…' : 'Email me a confirmation link'}
              </Button>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default DeleteAccountDialog;
