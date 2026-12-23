import { assertEquals, assertNotEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { privateCacheKey } from './cache-key.ts';
Deno.test('identical supplier searches never share cache keys across accounts', () => {
  assertNotEquals(privateCacheKey('account-a', 'abc'), privateCacheKey('account-b', 'abc'));
  assertEquals(privateCacheKey('account-a', 'abc'), privateCacheKey('account-a', 'abc'));
});
