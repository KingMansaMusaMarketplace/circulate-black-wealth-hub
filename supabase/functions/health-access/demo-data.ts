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
