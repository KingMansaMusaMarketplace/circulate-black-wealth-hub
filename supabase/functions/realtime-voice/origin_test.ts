import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { isTrustedVoiceOrigin } from './origin.ts';

Deno.test('voice rejects foreign and absent origins', () => {
  for (const origin of [null, 'null', 'https://attacker.example', 'https://1325.ai.attacker.example', 'https://other.lovable.app']) {
    assertEquals(isTrustedVoiceOrigin(origin), false);
  }
});
Deno.test('voice accepts company web and installed app origins', () => {
  for (const origin of ['https://1325.ai', 'https://www.1325.ai', 'https://health.1325.ai', 'capacitor://localhost', 'http://localhost', 'http://localhost:8080']) {
    assertEquals(isTrustedVoiceOrigin(origin), true);
  }
});