import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { canReadInsights } from './rules.ts';
Deno.test('only keys with the insights permission can read insights', () => {
  assertEquals(canReadInsights(['cmal', 'voice']), false);
  assertEquals(canReadInsights([]), false);
  assertEquals(canReadInsights(null), false);
  assertEquals(canReadInsights(['insights']), true);
});
