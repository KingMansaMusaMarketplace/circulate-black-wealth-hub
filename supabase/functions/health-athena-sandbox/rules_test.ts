import { assertEquals } from 'jsr:@std/assert';
import { ATHENA_BASE, ATHENA_PRACTICE, ATHENA_SCOPE, parseAthenaRequest } from './rules.ts';
Deno.test('only test practice 195900 patients can be opened', () => {
  assertEquals(parseAthenaRequest({ action: 'chart', patientId: 'a-195900.E-60178' })?.action, 'chart');
  assertEquals(parseAthenaRequest({ action: 'chart', patientId: 'a-1128700.E-1' }), null);
  assertEquals(parseAthenaRequest({ action: 'chart', patientId: 'a-195900.E-1/../x' }), null);
});
Deno.test('search takes a plain last name only', () => {
  assertEquals(parseAthenaRequest({ action: 'search', family: 'Doe' }), { action: 'search', family: 'Doe' });
  assertEquals(parseAthenaRequest({ action: 'search', family: 'Doe&_id=1' }), null);
});
Deno.test('co-pilot stays in Preview practice 195900 with read scopes only', () => {
  assertEquals(ATHENA_BASE, 'https://api.preview.platform.athenahealth.com');
  assertEquals(ATHENA_PRACTICE, '195900');
  assertEquals(ATHENA_SCOPE.split(' ').every(scope => scope.endsWith('.read')), true);
});
Deno.test('co-pilot never accepts import, sign or write actions', () => {
  for (const action of ['import', 'sign', 'write', 'draft']) {
    assertEquals(parseAthenaRequest({ action, patientId: 'a-195900.E-60178' }), null);
  }
});
