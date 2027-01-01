-- Let the unsubscribe page stop all emails.
--
-- The "Unsubscribe" link in the welcome email opened /unsubscribe, which only turned reminders off.
-- It now opens /unsubscribe?list=all, and that page calls unsubscribe_all_emails(). Like the other two
-- unsubscribe functions, it needs no sign-in and only works with the member's private token.

grant execute on function public.unsubscribe_all_emails(uuid) to anon, authenticated;
