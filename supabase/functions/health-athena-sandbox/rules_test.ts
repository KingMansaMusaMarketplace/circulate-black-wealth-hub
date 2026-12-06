import { assertEquals } from 'jsr:@std/assert';
import { ATHENA_BASE, ATHENA_PRACTICE, ATHENA_SCOPE, athenaVisitPaths, clinicalNoteTitleResources, encounterVisitResources, parseAthenaRequest } from './rules.ts';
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
Deno.test('visit history requests fixed read-only resources, practice and first-page limits', () => {
  assertEquals(ATHENA_SCOPE.includes('system/Encounter.read'), true);
  assertEquals(ATHENA_SCOPE.includes('system/DocumentReference.read'), true);
  assertEquals(athenaVisitPaths('a-195900.E-60178'), {
    encounters: 'Encounter?patient=a-195900.E-60178&ah-practice=Organization/a-1.Practice-195900&_count=20',
    noteTitles: 'DocumentReference?patient=a-195900.E-60178&category=clinical-note&ah-practice=Organization/a-1.Practice-195900&_count=20',
  });
});
Deno.test('server returns only completed-visit display fields', () => {
  const rows = encounterVisitResources({ entry: [{ resource: {
    resourceType: 'Encounter', id: 'e1', status: 'finished', type: [{ text: 'Office visit' }],
    period: { start: '2026-01-02' }, location: [{ location: { display: 'Test Clinic', reference: 'Location/private' } }],
    reasonCode: [{ text: 'Must not be forwarded' }],
  } }] });
  assertEquals(rows.length, 1);
  assertEquals(rows[0].id, 'e1');
  assertEquals(JSON.stringify(rows).includes('Must not be forwarded'), false);
  assertEquals(JSON.stringify(rows).includes('Location/private'), false);
});
Deno.test('server strips note bodies, attachment data and attachment links', () => {
  const rows = clinicalNoteTitleResources({ entry: [{ resource: {
    resourceType: 'DocumentReference', id: 'd1', status: 'current', docStatus: 'final', description: 'Follow-up note', date: '2026-01-02',
    content: [{ attachment: { title: 'Body title', data: 'private-body', url: 'https://example.invalid/private' } }],
  } }] });
  assertEquals(rows, [{ resourceType: 'DocumentReference', id: 'd1', status: 'current', docStatus: 'final', description: 'Follow-up note', type: undefined, date: '2026-01-02', context: { period: { start: '' } } }]);
  assertEquals(JSON.stringify(rows).includes('private-body'), false);
  assertEquals(JSON.stringify(rows).includes('example.invalid'), false);
});
