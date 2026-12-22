import { findVisit, lineSum } from './sample-visits';

type Found = { label: string; line: number; sum: string };
type Missing = { code: string; label: string };
type Template = { found: Found[]; missing: Missing[] };

const templates: Record<string, Template> = {
  'visit-back-pain-v1': {
    found: [
      { label: 'Reason for visit', line: 1, sum: '50c0fac4' },
      { label: 'Symptom severity', line: 2, sum: '21e51cad' },
      { label: 'Exam findings', line: 5, sum: '3b2e5579' },
      { label: 'Assessment', line: 7, sum: 'f79d2530' },
      { label: 'Plan', line: 8, sum: '34b89aa8' },
      { label: 'Follow-up', line: 9, sum: 'afbc612d' },
    ],
    missing: [
      { code: 'visit_time', label: 'Total visit time is not documented.' },
      { code: 'medication_review', label: 'No medication review is documented.' },
    ],
  },
  'visit-blood-pressure-v1': {
    found: [
      { label: 'Reason for visit', line: 1, sum: '84870a00' },
      { label: 'Medicine adherence', line: 2, sum: '4546c331' },
      { label: 'Vital signs', line: 4, sum: '911b761c' },
      { label: 'Exam findings', line: 5, sum: 'e0084aee' },
      { label: 'Assessment', line: 6, sum: '425d618a' },
      { label: 'Follow-up', line: 8, sum: '87f0a02a' },
    ],
    missing: [
      { code: 'medication_name', label: 'Medicine name and dose are not documented.' },
      { code: 'headache_details', label: 'Headache details (how long, how severe) are not documented.' },
      { code: 'visit_time', label: 'Total visit time is not documented.' },
    ],
  },
  'visit-knee-v1': {
    found: [
      { label: 'How the injury happened', line: 2, sum: '5953e9ff' },
      { label: 'Exam findings', line: 4, sum: '694ceecd' },
      { label: 'Exam limitation', line: 5, sum: 'e7b9a625' },
      { label: 'Assessment (unconfirmed)', line: 6, sum: 'd33242d6' },
      { label: 'Imaging ordered', line: 8, sum: '25032d8c' },
    ],
    missing: [
      { code: 'mri_reason', label: 'The medical reason for the MRI order is not tied to specific findings in writing.' },
      { code: 'pain_severity', label: 'Pain severity is not documented.' },
      { code: 'follow_up', label: 'A follow-up plan or date is not documented.' },
      { code: 'visit_time', label: 'Total visit time is not documented.' },
    ],
  },
};

/** Fictional documentation check. Never suggests billing codes or visit levels and never approves payment. */
export function checkSampleDocumentation(visitId: string) {
  const visit = findVisit(visitId);
  const template = templates[visitId];
  if (!visit || !template) throw new Error('Unknown sample visit');
  const found = template.found.map(({ label, line, sum }) => {
    const quote = visit.lines[line - 1];
    if (typeof quote !== 'string' || lineSum(quote) !== sum) throw new Error('Documentation source changed; review required');
    return { label, line, quote };
  });
  return {
    visitId, found, missing: template.missing,
    status: 'draft' as const, fictional: true as const, suggestsCodes: false as const, canSubmitClaim: false as const,
  };
}
export type SampleDocumentationCheck = ReturnType<typeof checkSampleDocumentation>;
