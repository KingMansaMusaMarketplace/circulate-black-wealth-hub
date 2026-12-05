export function isConfirmedRecipient(
  account: { email?: string | null; email_confirmed_at?: string | null } | null | undefined,
  recipient: string,
): boolean {
  return !!account?.email_confirmed_at && !!account.email &&
    account.email.trim().toLowerCase() === recipient.trim().toLowerCase();
}