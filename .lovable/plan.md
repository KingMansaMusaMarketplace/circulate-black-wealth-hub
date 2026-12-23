# Live conference demonstration for Dr. Atwater

## Recommended direction

Plan a live demonstration of 1325 Clinical EMR / EHR using entirely fictional patients. Do not import real records, including real records with names removed. Skipping the choice is not approval to open real-patient access or to implement this plan.

## Board Check

This is an advisory assessment, not a recorded vote from Kayla or the 42 Agentic AI Employees.

- Kayla: show a complete clinic visit rather than isolated screens.
- Clinical usability: choose a short, repeatable story that Dr. Atwater can present confidently.
- Privacy: use invented identities and medical histories; keep sample-data notices visible.
- Operations: prepare a rehearsal and a fallback before presenting to an audience.

Verdict: proceed with planning a fictional-patient demonstration; implementation waits for Thomas’s approval. Real-record conference use remains outside this plan.

## Steps in order

1. Verify the available demonstration workflows and access rules.
   Check scheduling, check-in, chart review, rehearsal scribe, draft orders and billing preparation. Identify which can be demonstrated end to end without adding features or making live-service claims.

2. Prepare a conference-only fictional scenario.
   Propose one orthopaedic visit and a small supporting patient list, using invented names, histories and results. Keep this separate from participating clinics’ records. Do not put Dr. Atwater’s name into patient forms or agreements.

3. Prepare a 10–15 minute presentation sequence.
   Walk through appointment arrival, chart review, a fictional visit conversation, note review, draft orders and billing preparation. Explain which actions are practice-only and which integrations are not live. Omit unsupported steps rather than implying they work.

4. Preserve access and privacy controls.
   Keep owner approval, one-device access, clinic separation and revocation. Keep real patients blocked. Use a dedicated approved presenter account or demonstration clinic only after verifying that the existing access model supports it safely. Do not create public chart links or bypass sign-in.

5. Prepare Dr. Atwater’s rehearsal guide.
   Supply opening language, what to click, what to say, and a clear closing invitation for doctors to request sample-data pilot access. Include a visible “Sample patients only” notice throughout the demonstration.

6. Test and prepare a fallback.
   Exercise the entire sequence as the presenter, including leaving and returning, access expiry or revocation, and checking that another clinic cannot see the demonstration records. Verify conference-size readability. Propose a fictional-only recording or screenshots as a fallback; creating or sharing them requires approval.

## Acceptance checks

- Every displayed patient and medical detail is invented.
- The presentation cannot open or import real records.
- No real appointment, prescription, claim or external record-system write is triggered.
- Only the approved presenter can access the demonstration clinic.
- Sample-data labels remain visible and the sequence finishes within 15 minutes.
- Claims about working features match checks performed during implementation.

## Technical details

Inspect the Clinical workspace, pilot access handling and clinic-scoped permissions before deciding whether existing screens and a separate test clinic are sufficient. Prefer reuse over a new page or new tables. Add targeted tests for any changed access or patient-data rule, and check the presenter flow in the running app.

## Held pending approval

No accounts, records, permissions or app files are changed by this plan. Implementation, any recorded fallback, contacting doctors and sharing presentation materials wait for Thomas’s go-ahead. Any proposal to use real records would require a separate privacy and authorization review, not approval of this fictional demonstration plan.
