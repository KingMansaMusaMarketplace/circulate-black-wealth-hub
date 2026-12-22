// Fixed fictional investor-demo fixtures. Served only after a server-verified preview grant or admin check.
export const DEMO_PATIENTS = [
  {
    id: 'p1', name: 'Jordan Sample', age: 54, sex: 'M', mrn: 'DEMO-10021', payer: 'Sample Health PPO',
    conditions: ['Type 2 diabetes', 'Hypertension', 'Lumbar disc herniation L4-L5'], allergies: ['Penicillin'], risk: 'High',
    vitals: [
      { date: '2026-07-02', bp: '148/94', hr: 82, a1c: 8.4, weight: 231 },
      { date: '2026-08-14', bp: '139/88', hr: 78, a1c: 7.9, weight: 226 },
      { date: '2026-09-25', bp: '131/84', hr: 74, a1c: 7.3, weight: 221 },
    ],
    meds: [
      { name: 'Metformin', dose: '1000 mg twice daily', status: 'Active' },
      { name: 'Lisinopril', dose: '20 mg daily', status: 'Active' },
      { name: 'Gabapentin', dose: '300 mg nightly', status: 'Review' },
    ],
    timeline: [
      { date: '2025-11-03', type: 'ER visit', note: 'Low back pain after motor-vehicle collision (sample).' },
      { date: '2025-12-10', type: 'MRI', note: 'L4-L5 disc protrusion, mild nerve contact (sample).' },
      { date: '2026-02-18', type: 'Surgery', note: 'Microdiscectomy L4-L5 (sample).' },
      { date: '2026-05-01', type: 'Physical therapy', note: '12 of 16 sessions completed (sample).' },
    ],
  },
  {
    id: 'p2', name: 'Avery Example', age: 67, sex: 'F', mrn: 'DEMO-10044', payer: 'Sample Medicare Advantage',
    conditions: ['Congestive heart failure', 'Chronic kidney disease stage 3'], allergies: ['None known'], risk: 'High',
    vitals: [
      { date: '2026-08-01', bp: '136/80', hr: 88, weight: 172 },
      { date: '2026-09-01', bp: '128/78', hr: 80, weight: 168 },
      { date: '2026-10-01', bp: '124/76', hr: 76, weight: 166 },
    ],
    meds: [
      { name: 'Furosemide', dose: '40 mg daily', status: 'Active' },
      { name: 'Carvedilol', dose: '12.5 mg twice daily', status: 'Active' },
    ],
    timeline: [
      { date: '2026-06-12', type: 'Hospital stay', note: 'Fluid overload, 3 nights (sample).' },
      { date: '2026-07-01', type: 'Enrolled', note: 'Remote monitoring program started (sample).' },
    ],
  },
  {
    id: 'p3', name: 'Morgan Placeholder', age: 41, sex: 'F', mrn: 'DEMO-10087', payer: 'Sample Commercial HMO',
    conditions: ['Asthma', 'Shoulder strain'], allergies: ['Latex'], risk: 'Low',
    vitals: [
      { date: '2026-09-10', bp: '118/74', hr: 70, weight: 149 },
      { date: '2026-10-08', bp: '116/72', hr: 68, weight: 148 },
    ],
    meds: [{ name: 'Albuterol inhaler', dose: 'As needed', status: 'Active' }],
    timeline: [{ date: '2026-09-10', type: 'Office visit', note: 'Work-related shoulder strain (sample).' }],
  },
] as const;

export const DEMO_APPOINTMENTS = [
  { time: '8:30 AM', patient: 'Jordan Sample', type: 'CME exam', room: 'Room 2' },
  { time: '10:00 AM', patient: 'Avery Example', type: 'Heart-failure follow-up', room: 'Telehealth' },
  { time: '1:15 PM', patient: 'Morgan Placeholder', type: 'Shoulder recheck', room: 'Room 1' },
] as const;

// Fictional case details for the preview screens. Never bundled into the app: sent only by the verified 'demo' action.
export const DEMO_CASES = {
  inbox: [
  { kind: 'Lab result', pri: 'Urgent', patient: 'Avery Example', text: 'Potassium 5.6 mmol/L (high). Kayla: flagged for the doctor; current medications listed in the chart. Doctor decides next steps.', due: 'Today' },
  { kind: 'Refill request', pri: 'Normal', patient: 'Jordan Sample', text: 'Gabapentin 300 mg — flagged: 3rd early refill in 90 days. Review before signing.', due: 'Today' },
  { kind: 'Note to sign', pri: 'Normal', patient: 'Morgan Placeholder', text: 'Shoulder follow-up note drafted by Kayla from the visit. Ready for signature.', due: 'Today' },
  { kind: 'Patient message', pri: 'Normal', patient: 'Avery Example', text: '"My ankles are a little swollen this week." Kayla matched it to a 3 lb weight gain from home scale.', due: 'Today' },
  { kind: 'Lab result', pri: 'Routine', patient: 'Jordan Sample', text: 'A1c 6.9% (down from 7.4%). Result ready for the doctor’s review, with the prior value shown.', due: 'This week' },
  { kind: 'Prior auth update', pri: 'Routine', patient: 'Morgan Placeholder', text: 'Shoulder PT, 8 sessions — approved by Sample Commercial HMO.', due: 'This week' },
],
  carePlans: [
  { patient: 'Avery Example', program: 'CCM + RPM', conditions: 'Heart failure, Type 2 diabetes', minutes: 41, goal: 20, code: 'CPT 99490 + 99439',
    goals: [['Daily weight logged', 90], ['Sodium under 2 g/day', 70], ['A1c under 7.5%', 100]], next: 'Call Friday to review swelling and weight trend.' },
  { patient: 'Jordan Sample', program: 'CCM', conditions: 'Hypertension, Type 2 diabetes, chronic back pain', minutes: 24, goal: 20, code: 'CPT 99490',
    goals: [['Blood pressure under 130/80', 55], ['Walk 20 min, 5 days/week', 40], ['Reduce gabapentin use', 30]], next: 'Pain-management referral pending after CME exam.' },
  { patient: 'Morgan Placeholder', program: 'Not enrolled', conditions: 'Hypothyroidism', minutes: 0, goal: 20, code: '—',
    goals: [['TSH in normal range', 80]], next: 'Kayla: qualifies only with 2+ chronic conditions — not eligible yet.' },
],
  labPanels: [
  { patient: 'Avery Example', panel: 'Basic Metabolic Panel (BMP)', date: 'Oct 14', status: 'Resulted', kayla: 'Potassium is above the reference range and kidney function is lower than the prior result. Flagged for the doctor’s review, with current medications shown from the chart.',
    rows: [{ test: 'Potassium', value: '5.6 mmol/L', range: '3.5–5.1', flag: 'H' }, { test: 'Sodium', value: '138 mmol/L', range: '135–145', flag: '' }, { test: 'Creatinine', value: '1.4 mg/dL', range: '0.6–1.2', flag: 'H' }, { test: 'Glucose', value: '128 mg/dL', range: '70–99', flag: 'H' }] },
  { patient: 'Jordan Sample', panel: 'Hemoglobin A1c', date: 'Oct 10', status: 'Resulted', kayla: 'A1c improved from 7.4% to 6.9% over 3 months. At goal — continue current plan.',
    rows: [{ test: 'Hemoglobin A1c', value: '6.9 %', range: '< 7.0 goal', flag: '' }] },
  { patient: 'Morgan Placeholder', panel: 'Thyroid Panel (TSH, Free T4)', date: 'Oct 15', status: 'Pending', kayla: 'Sample collected this morning. Results expected within 24 hours.', rows: [] },
],
  prescriptions: [
  { patient: 'Avery Example', drug: 'Lisinopril', dose: '20 mg, once daily', refills: 2, pharmacy: 'Sample Pharmacy #12', status: 'Active' },
  { patient: 'Avery Example', drug: 'Spironolactone', dose: '25 mg, once daily', refills: 1, pharmacy: 'Sample Pharmacy #12', status: 'Active' },
  { patient: 'Avery Example', drug: 'Metformin', dose: '1000 mg, twice daily', refills: 3, pharmacy: 'Sample Pharmacy #12', status: 'Active' },
  { patient: 'Jordan Sample', drug: 'Gabapentin', dose: '300 mg, three times daily', refills: 0, pharmacy: 'Sample Mail Order', status: 'Refill requested' },
  { patient: 'Jordan Sample', drug: 'Amlodipine', dose: '10 mg, once daily', refills: 4, pharmacy: 'Sample Mail Order', status: 'Active' },
  { patient: 'Morgan Placeholder', drug: 'Levothyroxine', dose: '75 mcg, once daily', refills: 5, pharmacy: 'Sample Pharmacy #3', status: 'Active' },
],
  interactions: [
  { level: 'Major', patient: 'Avery Example', text: 'Lisinopril + Spironolactone can raise potassium. Today\'s potassium is 5.6 (high). Review before the next refill.' },
  { level: 'Caution', patient: 'Jordan Sample', text: 'Gabapentin: 3rd early refill request in 90 days. Check the state prescription-monitoring report before approving.' },
  { level: 'Caution', patient: 'Avery Example', text: 'Metformin: creatinine is 1.4. Confirm kidney function (eGFR) supports the current dose.' },
],
  audit: [
  { time: '8:14 AM', user: 'Dr. Sample (Physician)', action: 'Viewed chart', patient: 'Jordan Sample', detail: 'Opened CME record summary', flag: '' },
  { time: '8:21 AM', user: 'Kayla (Agentic AI Co-Pilot)', action: 'Generated summary', patient: 'Jordan Sample', detail: 'Built treatment timeline from 412 sample pages', flag: '' },
  { time: '8:40 AM', user: 'R. Example (Nurse)', action: 'Edited vitals', patient: 'Avery Example', detail: 'Weight 182 lb → 185 lb', flag: '' },
  { time: '9:02 AM', user: 'Dr. Sample (Physician)', action: 'Signed note', patient: 'Morgan Placeholder', detail: 'Shoulder follow-up note signed', flag: '' },
  { time: '9:15 AM', user: 'T. Placeholder (Billing)', action: 'Exported claim', patient: 'Avery Example', detail: 'Claim CLM-5004 appeal packet (PDF)', flag: '' },
  { time: '9:48 AM', user: 'J. Demo (Front desk)', action: 'Viewed chart', patient: 'Jordan Sample', detail: 'Opened full chart — not on today\'s assigned list', flag: 'Unusual access' },
  { time: '10:05 AM', user: 'Unknown device', action: 'Failed sign-in', patient: '—', detail: '3 failed attempts for account r.example — account locked', flag: 'Security' },
],
  referrals: [
  { patient: 'Jordan Sample', to: 'Pain Management · Dr. Example', reason: 'Chronic low back pain after accident', step: 2, packet: 'MRI, CME summary, med list' },
  { patient: 'Avery Example', to: 'Cardiology · Sample Heart Center', reason: 'Heart failure follow-up', step: 4, packet: 'Echo, BMP, weight trend' },
  { patient: 'Morgan Placeholder', to: 'Physical Therapy · Sample PT', reason: 'Shoulder strain', step: 3, packet: 'Visit note, prior auth approval' },
],
  callScript: [
  { who: 'Kayla', text: "Hi, this is Kayla calling from your doctor's office. Am I speaking with Avery?" },
  { who: 'Patient', text: 'Yes, this is Avery.' },
  { who: 'Kayla', text: 'For your privacy, can you please confirm your date of birth?' },
  { who: 'Patient', text: "Sure. It's March 4th, 1960. (sample)" },
  { who: 'Kayla', text: "Thank you. You came home from the hospital last week. How are you feeling — better, the same, or worse?" },
  { who: 'Patient', text: 'A little better, but my ankles are more swollen than yesterday.' },
  { who: 'Kayla', text: 'Thank you for telling me. Did you weigh yourself this morning?' },
  { who: 'Patient', text: 'Yes — 170 pounds. It was 166 two days ago.' },
  { who: 'Flag', text: 'Safety rule triggered: weight up 4 lb in 2 days + new swelling. Escalating to the nurse.' },
  { who: 'Kayla', text: "That change matters, so I'm connecting you with Nurse Taylor right now. Please stay on the line." },
],
  callTitle: 'Sample call: Avery Example — after-hospital check-in',
  morningBrief: [
    { lead: 'Jordan Sample', text: ': CME exam at 8:30. Record summary and fault timeline are ready.' },
    { lead: 'Avery Example', text: ': weight is down 6 lb over 60 days. Heart-failure plan is working.' },
    { lead: 'Claim CLM-5001', text: ' was denied for a missing prior authorization. Kayla has drafted the request.' },
    { lead: '', text: '1 medicine flagged for review: Gabapentin for Jordan Sample.' },
  ],
  videoVisits: [
    { time: '1:00 PM', patient: 'Avery Example', reason: 'Swelling + weight check (RPM follow-up)', status: 'Waiting room' },
    { time: '1:30 PM', patient: 'Morgan Placeholder', reason: 'Thyroid lab review', status: 'Checked in' },
    { time: '2:15 PM', patient: 'Jordan Sample', reason: 'Medication review', status: 'Scheduled' },
  ],
  cme: {
    title: 'Case: Jordan Sample v. Sample Insurance Co.',
    summary: 'Compulsory Medical Examination · 4,000 pages · 38 providers · 14 imaging studies (sample)',
    findings: [
      { text: 'Back pain first recorded at the ER on 2025-11-03, the same day as the collision', page: 'p. 112' },
      { text: 'Earlier record from 2023 shows mild back stiffness, so a pre-existing condition question exists', page: 'p. 1,904' },
      { text: 'MRI on 2025-12-10 shows a new L4-L5 protrusion not seen on the 2023 X-ray', page: 'p. 640' },
      { text: 'Physical therapy stopped at 12 of 16 sessions', page: 'p. 3,277' },
    ],
    conflicts: [
      'Two providers list different injury dates (p. 88 vs p. 2,415).',
      'Pain score reported as 3/10 and 8/10 on the same day (p. 1,120, p. 1,122).',
      '214 pages are duplicates and were set aside.',
    ],
  },
};
