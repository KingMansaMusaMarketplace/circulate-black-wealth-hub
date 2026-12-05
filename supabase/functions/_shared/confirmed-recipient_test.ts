import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { isConfirmedRecipient } from './confirmed-recipient.ts';

Deno.test('anonymous address input does not prove email ownership', () => {
  assertEquals(isConfirmedRecipient(null, 'victim@example.invalid'), false);
});
Deno.test('unconfirmed account cannot trigger external confirmations', () => {
  assertEquals(isConfirmedRecipient({ email: 'victim@example.invalid', email_confirmed_at: null }, 'victim@example.invalid'), false);
});
Deno.test('confirmed account cannot target another recipient', () => {
  assertEquals(isConfirmedRecipient({ email: 'caller@example.invalid', email_confirmed_at: '2026-12-05' }, 'victim@example.invalid'), false);
});
Deno.test('confirmed own address is allowed case-insensitively', () => {
  assertEquals(isConfirmedRecipient({ email: 'Caller@example.invalid', email_confirmed_at: '2026-12-05' }, ' caller@example.invalid '), true);
});