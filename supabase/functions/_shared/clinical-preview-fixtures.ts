// Fictional case wording for the private clinical preview. The app does not carry it:
// health-access sends it only after a server-verified approval or administrator check.
// REVIEW pages copy health-kayla-review/sample-case.ts (a test keeps them identical).
export const CLINICAL_PREVIEW_FIXTURES = {
  delegation: {
    patient: 'Avery Example (fictional)',
    chart: [
  'Medication list (sample): Lisinopril 10 mg daily.',
  'Problem list (sample): Hypertension; history of nausea with prior therapy.',
  'Allergies (sample): Penicillin — rash.',
  'Kidney function (sample): creatinine 1.0 mg/dL on 2026-09-02.',
],
    spokenRequest: 'I need a PET scan in three months before follow-up, a serum PSA before the next visit, and ondansetron 4 mg every 8 hours as needed for nausea, dispense 42, three refills, to Redwood Pharmacy.',
    orders: [
  { id: 'pet', kind: 'Imaging', summary: 'PET scan', timing: 'About 3 months, before follow-up (date not booked)', questions: [
    { question: 'Taking metformin?', answer: 'no', sourceLine: 1 },
    { question: 'Implanted cardiac device?', answer: 'unknown', sourceLine: null },
    { question: 'Recent kidney function on file?', answer: 'yes', sourceLine: 4 },
  ] },
  { id: 'psa', kind: 'Laboratory', summary: 'Serum PSA', timing: 'Before next visit (date not booked)', questions: [
    { question: 'Supporting reason listed in chart?', answer: 'unknown', sourceLine: null },
  ] },
  { id: 'ondansetron', kind: 'Prescription', summary: 'Ondansetron 4 mg every 8 hours as needed for nausea · dispense 42 · 3 refills · Redwood Pharmacy (fictional)', timing: 'On signature', questions: [
    { question: 'Allergies on file?', answer: 'yes', sourceLine: 3 },
    { question: 'Interaction screening performed?', answer: 'unknown', sourceLine: null },
  ] },
],
    inbox: [
  { id: 'i1', type: 'Refill request', text: 'Lisinopril 10 mg refill, unchanged dose (sample).', route: 'staff_protocol', reason: 'Matches the routine refill rule.' },
  { id: 'i2', type: 'Form', text: 'Work-status form for a shoulder strain (sample).', route: 'staff_protocol', reason: 'Matches the forms rule.' },
  { id: 'i3', type: 'Records request', text: 'Outside specialist requests visit notes (sample).', route: 'staff_protocol', reason: 'Matches the records rule.' },
  { id: 'i4', type: 'Patient message', text: '"My new medicine makes me dizzy." (sample)', route: 'doctor_judgment', reason: 'New symptom — needs physician judgment.' },
  { id: 'i5', type: 'Result question', text: 'Patient viewed a result before review and is worried (sample).', route: 'doctor_judgment', reason: 'Result explanation — needs physician judgment.' },
],
  },
  cardiology: {
    title: 'Reported palpitations — Casey Example',
    transcript: [
  'Doctor: Casey Example, this is a fictional cardiology consultation for a reported fluttering heartbeat.',
  'Patient: I noticed a fluttering feeling twice last week. I did not write down how long it lasted.',
  'Patient: I have a copy of a heart tracing from another office, but I did not bring it today.',
  'Doctor: The outside tracing is not available in this sample record.',
  'Doctor: I cannot establish the cause from this conversation alone. No diagnosis is confirmed in this example.',
  'Doctor: We will request the outside tracing for review before deciding on further evaluation.',
],
  },
  review: {
    patient: 'Jordan Sample',
    pages: [
  { page: 1, file: '01_Pre-incident.txt', date: '2025-01-10', text: 'FICTIONAL SAMPLE — Jordan Sample. Sample Primary Care. Intermittent low back pain documented. No leg weakness reported. Conservative care discussed.' },
  { page: 2, file: '02_Incident-and-ER.txt', date: '2025-03-02', text: 'FICTIONAL SAMPLE — Jordan Sample. Sample General ER. Motor vehicle collision on 2025-03-02. Patient reports new low back pain and denies prior back symptoms. Examination: strength 5/5 in both legs. No fracture on lumbar radiographs. Follow-up advised.' },
  { page: 3, file: '03_Imaging.txt', date: '2025-03-18', text: 'FICTIONAL SAMPLE — Jordan Sample. Sample Imaging Center. Lumbar MRI describes L4-L5 disc protrusion and mild nerve contact. No prior MRI provided for comparison. This imaging report does not establish when the protrusion developed.' },
  { page: 4, file: '04_Therapy.txt', date: '2025-04-01', text: 'FICTIONAL SAMPLE — Jordan Sample. Sample Physical Therapy. Patient reports persistent low back pain. Exercises documented. A further appointment was planned for 2025-04-08. No attendance record for that appointment is included in this sample bundle.' },
  { page: 5, file: '05_Follow-up.txt', date: '2025-05-20', text: 'FICTIONAL SAMPLE — Jordan Sample. Sample Spine Clinic. Patient reports right leg weakness. Examination records strength 5/5 bilaterally. These entries differ but do not prove fabrication or rule out symptoms. Physician assessment required.' },
  { page: 6, file: '06_Record-index.txt', date: 'Not stated', text: 'FICTIONAL SAMPLE — Bundle index. Included: primary care, emergency visit, MRI, therapy and spine follow-up. Missing from this bundle: prior MRI comparison and therapy attendance after 2025-04-01. Missing documents do not prove missing treatment. No causation, disability or legal opinion is supplied.' },
],
    flags: [
    { title: 'Prior symptom history differs', detail: 'Primary care documents earlier back pain; the emergency record reports denial of prior symptoms. Reconcile with a physician; do not infer dishonesty.', sources: [
      { page: 1, quote: 'Intermittent low back pain documented.' },
      { page: 2, quote: 'Patient reports new low back pain and denies prior back symptoms.' },
    ] },
    { title: 'Imaging onset cannot be established', detail: 'No prior MRI comparison is supplied. The imaging date is not the date the protrusion developed.', sources: [
      { page: 3, quote: 'No prior MRI provided for comparison.' },
      { page: 3, quote: 'This imaging report does not establish when the protrusion developed.' },
    ] },
    { title: 'Planned attendance is unverified', detail: 'April 8 was planned, not a confirmed visit. Missing attendance documentation does not prove missed treatment.', sources: [
      { page: 4, quote: 'A further appointment was planned for 2025-04-08. No attendance record for that appointment is included in this sample bundle.' },
      { page: 6, quote: 'Missing documents do not prove missing treatment.' },
    ] },
    { title: 'Reported weakness & exam differ', detail: 'Preserve both the patient report and recorded strength. A physician must interpret the difference.', sources: [
      { page: 5, quote: 'Patient reports right leg weakness. Examination records strength 5/5 bilaterally.' },
      { page: 5, quote: 'These entries differ but do not prove fabrication or rule out symptoms.' },
    ] },
    { title: 'Index date missing', detail: 'The index is shown separately from dated clinical events; no date is inferred.', sources: [
      { page: 6, quote: 'FICTIONAL SAMPLE — Bundle index.' },
    ] },
  ],
  },
};
