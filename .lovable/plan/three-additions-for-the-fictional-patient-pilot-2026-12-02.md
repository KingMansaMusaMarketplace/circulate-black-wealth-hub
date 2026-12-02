# Three additions for the fictional-patient pilot

## Scope
Extend the existing Pilot Patients, Schedule and My Chart screens. Keep the current private-viewing approval, clinic roles and real-patient locks unchanged. No ambient recording, automatic clinical decisions, outside messages or live integrations.

## 1. Visit-completion work queue
- Add a staff work queue showing unfinished visit notes, outstanding orders, billing-preparation gaps and follow-up tasks for fictional patients.
- Give each task a responsible team member, due date and clear status; filter by assigned person, task type and overdue work.
- Open the relevant patient screen from the task. Read actual saved status instead of treating a checked task as a signed note or completed order.
- Respect existing chart permissions: administrative staff must not see clinical note or order details they cannot already access.

## 2. Patient self-scheduling and cancellation waitlist
- Staff publish bookable appointment slots with a provider, visit type, duration and time. Do not invent clinic opening hours or availability.
- Linked, approved tester accounts book only for their own fictional patient through My Chart, using the same schedule and conflict protections as staff.
- Let testers cancel or move a permitted upcoming appointment, with confirmation and protection against conflicting changes.
- Let testers join or leave a cancellation waitlist. Offer released compatible slots in My Chart in a clear, fair order; recheck availability when an offer is accepted.
- Show requests, offers and bookings to staff. No text messages, emails or automatic clinical triage.

## 3. Digital pre-visit check-in
- Add an appointment-specific check-in form in My Chart for fictional contact and insurance details, a structured visit form, and a clearly labeled sample acknowledgment—not an executable medical consent agreement.
- Require a made-up-data attestation. Do not accept insurance-card photos, identity documents or other uploads.
- Save submissions as pending review, visible to authorized clinic staff and the linked tester only.
- Staff compare proposed details with the current fictional chart, accept allowed updates or return the submission for correction. Patient submission alone never changes the chart or marks arrival.
- Retain submission and review history; keep actual appointment check-in as a separate staff action.

## Technical approach
- Reuse the existing preview-protected Supabase client, clinic membership checks, patient portal links, scheduling rules and privacy shell.
- Add only the protected records and narrowly scoped actions needed for tasks, bookable slots, waitlist offers and check-in submissions.
- Enforce fictional-only access, approved sessions, clinic isolation, permitted roles and valid status changes on the server—not just on the screens.
- Make booking and offer acceptance atomic so two testers cannot take the same slot. Preserve existing provider-overlap protection.
- Use existing design controls and semantic colors; keep new screens readable on phones and desktops.

## Verification
- Add targeted tests for fictional-only restrictions, own-patient portal access, role boundaries, slot conflicts, waitlist acceptance and staff-reviewed check-in.
- Exercise the saved workflows while signed in, including reading back booked appointments, assigned tasks and reviewed submissions.
- Check phone and desktop layouts and existing scheduling/portal regressions. Clearly report any step that cannot be verified with available accounts.

## Not included
Real-patient intake, legal consent signing, card uploads, reminder delivery, recording visits, AI-generated clinical advice, automatic signatures, athenahealth write-back, pharmacy/lab transmission or live billing.