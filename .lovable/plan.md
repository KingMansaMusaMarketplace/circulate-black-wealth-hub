# Close the gaps with iScribe in 1325 Clinical

## Board Check

- Kayla (chair): iScribe wins on three things a doctor feels every visit: personal shortcuts, orders captured while talking, and billing codes proposed from the note. Those are the gaps worth closing first.
- Compliance: everything stays rehearsal only, with made-up test patients. No accuracy claims, no real recordings, nothing sent to an insurer.
- Clinical usability: the doctor must accept, edit or reject every shortcut, order and code. Nothing is added or signed automatically.
- Growth: these features matter most to the international pilot doctors, who have no other records system to lean on.

Verdict: Proceed, with one decision for Thomas (step 4).

## What exists today (checked in the code)

- The rehearsal visit scribe listens, drafts the four note sections and keeps only lines backed word for word by what was said. It has no personal shortcuts, no specialty styles and does not capture orders.
- Practice billing asks the doctor or biller to type every diagnosis and procedure code. The screen says "1325 doesn't suggest codes", and the project rules repeat that.
- iScribe advertises: notes in about 30 seconds, provider-specific shortcuts ("macros"), personal formatting, orders added during recording, diagnosis and visit-level code capture, an administrator activity view, and an iPhone/iPad app.

## Steps, in build order

1. My shortcuts
   Each doctor saves their own named phrases (for example "normal knee exam") with the full wording. Saying or typing the name while drafting a note drops in the full text, clearly marked as a shortcut so the doctor confirms it applies to this patient. Shortcuts are private to the doctor's clinic.

2. Note style per doctor
   A doctor picks a specialty layout (general, orthopaedic to start) and a few preferences: short or detailed wording, bullet lines or paragraphs. The scribe drafts in that style. The word-for-word backing rule stays unchanged.

3. Orders heard during the visit
   When the rehearsal conversation mentions a test, imaging, referral or prescription, the scribe lists them as "Orders mentioned". The doctor taps to turn each into a draft order on the existing Orders screen, or dismisses it. Nothing is ordered automatically.

4. Code suggestions on practice claims (needs your decision)
   After a note is signed, Kayla proposes diagnosis codes and a visit level, each showing the note line it rests on. The doctor or biller accepts, changes or rejects each one; rejected and accepted counts are kept so pilot doctors can later score how often Kayla was right. Labelled "Suggestion, not billing advice", test patients only, no accuracy figure shown.
   This reverses today's rule that 1325 never suggests codes. Approving this plan approves that change for practice claims only. If you would rather keep the rule, tell me and I will drop this step.

5. Pilot activity view for you
   In the Admin Dashboard, a simple table per pilot doctor: last visit, notes drafted, notes signed, shortcuts created, suggestions accepted. Counts only, no chart content.

## Not included

- Writing notes or codes into athenahealth, eClinicalWorks or Epic (our access there is read-only).
- Recording real appointments or real patients.
- Any stated accuracy percentage, until pilot doctors score staged visits.
- A separate phone app for the scribe; it keeps working inside the existing app.

## Technical details

- New tables with clinic-scoped row-level security and grants: `hc_pilot_scribe_shortcuts` (owner doctor, name, body), `hc_pilot_scribe_preferences` (one row per doctor), `hc_pilot_code_suggestions` (note id, code, kind, source line, decision). All refuse rows tied to `is_real = true` patients.
- `health-pilot-scribe`: accept preferences and shortcut names in the request; expand shortcuts server-side as marked lines exempt from the quote check but flagged `from_shortcut`; add an `orders_mentioned` list, each item requiring a supported quote via the existing `quoteSupported` rule. Mirror limits in `src/lib/clinical/scribe.ts`.
- New function `health-pilot-code-suggest`: signed test-patient notes only, OpenAI calls through the pinned organization headers with `store: false`, output validated against `ICD10_PATTERN` / `PROCEDURE_PATTERN` and dropped when the cited note line is absent.
- UI: `VisitScribe.tsx` (shortcuts, style, orders mentioned), a small shortcuts manager, `PilotOrders.tsx` prefilled draft, `PilotBilling.tsx` suggestion panel replacing the "doesn't suggest codes" line for practice claims; `PRACTICE_BILLING` notice and both AGENTS.md rules updated to match.
- Kayla's product-help catalogue gets entries for the new screens, then a scoreboard run.
- Tests: shortcut expansion and marking, orders needing a supported quote, code suggestions rejected without a source line or for real patients, and admin counts.
- Routes unchanged; both routers untouched.

## Optional ideas

- Urology layout after orthopaedic.
- Shared clinic-wide shortcuts alongside personal ones.
