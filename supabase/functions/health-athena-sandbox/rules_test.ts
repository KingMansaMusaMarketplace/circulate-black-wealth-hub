import { assertEquals } from 'jsr:@std/assert';
import { parseAthenaRequest } from './rules.ts';
Deno.test('only test practice 195900 patients can be opened', () => {
  assertEquals(parseAthenaRequest({ action: 'chart', patientId: 'a-195900.E-60178' })?.action, 'chart');
  assertEquals(parseAthenaRequest({ action: 'chart', patientId: 'a-1128700.E-1' }), null);
  assertEquals(parseAthenaRequest({ action: 'chart', patientId: 'a-195900.E-1/../x' }), null);
});
Deno.test('search takes a plain last name only', () => {
  assertEquals(parseAthenaRequest({ action: 'search', family: 'Doe' }), { action: 'search', family: 'Doe' });
  assertEquals(parseAthenaRequest({ action: 'search', family: 'Doe&_id=1' }), null);
});
