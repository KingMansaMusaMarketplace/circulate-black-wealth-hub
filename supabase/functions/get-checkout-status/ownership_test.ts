import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { findOwnedCheckout } from './ownership.ts';

Deno.test('foreign checkout is never retrieved globally', async () => {
  const calls: string[] = [];
  const found = await findOwnedCheckout('cs_foreign', ['cus_own'], async (customer) => {
    calls.push(customer);
    return { data: [{ id: 'cs_own' }], has_more: false };
  });
  assertEquals(found, null);
  assertEquals(calls, ['cus_own']);
});
Deno.test('own checkout is returned through bound customer pagination', async () => {
  const found = await findOwnedCheckout('cs_own', ['cus_own'], async (_, after) =>
    after ? { data: [{ id: 'cs_own' }], has_more: false } : { data: [{ id: 'cs_previous' }], has_more: true });
  assertEquals(found?.id, 'cs_own');
});
Deno.test('no customer binding means no payment provider request', async () => {
  let calls = 0;
  const found = await findOwnedCheckout('cs_any', [], async () => {
    calls++;
    return { data: [], has_more: false };
  });
  assertEquals(found, null);
  assertEquals(calls, 0);
});