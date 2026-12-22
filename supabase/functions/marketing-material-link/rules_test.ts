import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { mayOpen, storagePath } from './rules.ts';

Deno.test('only signed-in people open active materials; administrators open any', () => {
  assertEquals(mayOpen(false, false, { is_active: true }), false);
  assertEquals(mayOpen(true, false, { is_active: true }), true);
  assertEquals(mayOpen(true, false, { is_active: false }), false);
  assertEquals(mayOpen(true, false, null), false);
  assertEquals(mayOpen(true, true, { is_active: false }), true);
  assertEquals(mayOpen(false, true, { is_active: true }), false);
});

Deno.test('storage path stays inside the marketing files storage', () => {
  assertEquals(storagePath('templates/welcome-email.html'), 'templates/welcome-email.html');
  assertEquals(storagePath('https://x.supabase.co/storage/v1/object/public/marketing-materials/a%20b.png?x=1'), 'a b.png');
  assertEquals(storagePath('https://evil.example/file.png'), null);
  assertEquals(storagePath('../other/file.png'), null);
  assertEquals(storagePath('/abs.png'), null);
  assertEquals(storagePath(''), null);
  assertEquals(storagePath(null), null);
});
