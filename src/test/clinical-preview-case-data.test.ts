import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { isDemoCases } from '@/pages/health/demo-data';

// The preview page must not carry sample case details in the app itself:
// they are sent by the server only after the approval check.
describe('clinical preview case details', () => {
  it('are not bundled into the preview page', () => {
    const page = readFileSync('src/pages/health/HealthDemoPage.tsx', 'utf8');
    for (const text of ['Avery Example', 'Jordan Sample', 'Morgan Placeholder', 'CLM-5001', 'Gabapentin', 'Potassium']) {
      expect(page).not.toContain(text);
    }
  });

  it('are served by the approval-checked server action', () => {
    const server = readFileSync('supabase/functions/health-access/demo-data.ts', 'utf8');
    expect(server).toContain('DEMO_CASES');
    expect(server).toContain('carePlans');
  });

  it('refuses an incomplete server answer', () => {
    expect(isDemoCases(undefined)).toBe(false);
    expect(isDemoCases({ inbox: [{}] })).toBe(false);
  });
});
