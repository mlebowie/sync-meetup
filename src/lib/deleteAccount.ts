import { supabase } from '@/integrations/supabase/client';

/**
 * Deleting an account takes two confirmations: one in the app (which emails a link) and one from
 * that link. The work happens in the delete-account edge function.
 */

type Reply = { ok?: boolean; email?: string; valid?: boolean; firstName?: string | null; deleted?: boolean; error?: string };

const call = async (body: Record<string, unknown>): Promise<Reply> => {
  const { data, error } = await supabase.functions.invoke('delete-account', { body });
  if (!error) return (data ?? {}) as Reply;
  // Non-2xx: the function's own message is in the response body.
  const context = (error as { context?: Response }).context;
  try {
    const parsed = (await context?.json()) as Reply | undefined;
    if (parsed?.error) return { error: parsed.error };
  } catch {
    // not JSON
  }
  return { error: 'Something went wrong. Please try again.' };
};

/** Step 1 (signed in): sends the confirmation link. Returns the address it went to, or an error. */
export async function requestAccountDeletion(): Promise<{ email?: string; error?: string }> {
  const r = await call({ action: 'request' });
  return r.error ? { error: r.error } : { email: r.email };
}

/** Whether an emailed link can still be used, and the member's first name for the page. */
export async function checkDeletionLink(token: string): Promise<{ valid: boolean; firstName: string | null }> {
  const r = await call({ action: 'check', token });
  return { valid: !!r.valid, firstName: r.firstName ?? null };
}

/** Step 2 (from the link): deletes the account for good. */
export async function confirmAccountDeletion(token: string): Promise<{ deleted: boolean; error?: string }> {
  const r = await call({ action: 'confirm', token });
  if (r.deleted) return { deleted: true };
  return { deleted: false, error: r.error ?? (r.valid === false ? 'This link has expired or was already used.' : undefined) };
}

/** Everything SYNC keeps in this browser (profile, backups, tags, notes, settings). */
export function wipeLocalSyncData(storage: Storage = window.localStorage) {
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && /^sync[._:]/i.test(k)) keys.push(k);
    }
    keys.forEach(k => storage.removeItem(k));
  } catch {
    // Storage blocked: nothing to clear.
  }
}
