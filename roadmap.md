# Roadmap — Agentic AI Employee upgrades (approved Dec 9, 2026)
- [x] 1. Repair the team's work log: fresh valid schedules for the listing finder, verifier and daily listing-quality check (report-only); Morning Briefing warns when a scheduled job goes quiet.
- [ ] Thomas: restore the web search account (Perplexity) — the new-listing finder is accepted again but skips every run because that account is refused.
- [ ] Thomas: delete the seven refused schedules owned by the read-only database user (jobs 6, 7, 8, 16, 17, 25, 26) in the Supabase dashboard; the build tool is not permitted to remove them.
- [x] 2. Results scorecard: owner decisions and what followed are recorded per employee (client drafts first), shown under the report card on the Kayla scoreboard, and read by Kayla before she writes the next draft; optional "what was wrong?" reason on Dismiss / Prepare again.
- [ ] Thomas: publish, then open Client Drafts and the Kayla scoreboard signed in (the two changed screens could not be opened by the build tool).
- [ ] Later for the scorecard: record results for the other employees as their work starts being used (review replies, grant matches, price suggestions have no decisions yet).
- [x] 3. Shared company library: Company Library page in the Admin Dashboard (draft → approve → retire); approved entries are read by every Kayla chat, voice, the shopping assistant, the public demo, client drafts and the scoreboard; team-only entries reach signed-in administrators only.
- [ ] Thomas: publish, open Admin Dashboard → Company Library, approve or correct the six drafts, then run the Kayla scoreboard once (needs AI credits).
- [x] 4. Bigger jobs done in steps: Team Projects page in the Admin Dashboard; the team plans 2–5 steps, does one step per run, assembles the result, the reviewer checks it, and it waits for the owner. Up to 5 projects a day, at most 2 web lookups each; finished projects appear in the Morning Briefing. Live test run completed end to end and was removed.
- [ ] Thomas: publish, open Admin Dashboard → Team Projects and start one real project (the page itself could not be opened by the build tool).
- [x] 5. New-model check every quarter: New-Model Check page in the Admin Dashboard; on the first day of each quarter the newest eligible model is tried on the same scoreboard questions as the model in use for Kayla's everyday and deeper answers; a switch happens only by the owner's click when the newer model scored better (or the same while the model in use is being retired), with one-click undo. Results appear in the Morning Briefing.
- [ ] Thomas: publish, open Admin Dashboard → New-Model Check and decide on the two first test results (the page itself could not be opened by the build tool).
- [ ] Offer to Thomas: about 35 background helpers (listing checks, descriptions, summaries and others) still use the everyday model its maker retires on January 28, 2027; moving them needs his go-ahead.
- [x] 6. New connections
  - [x] Inbox and calendar: the connected Outlook (Thomas@1325.ai) — sent drafts are marked "replied by email" when mail from that person arrives (arrival time only, never the words), and the Morning Briefing shows today's meeting count and first start time. Live-tested.
  - [x] Phone alert: the briefing's top three (counts only) go to Slack once a day with the morning email, plus a "Send to my phone" button. Live test arrived in #all-mansa-musa-marketplace.
  - [x] Customer tracker: HubSpot with Thomas's own login, look-up only — a "Check HubSpot" button on each client draft shows whether the person is already a contact. Built but not yet live.
- [ ] Thomas: open Connectors › HubSpot › App provisioning and approve it, then tell the build tool so the HubSpot app can be created; after that, press Connect HubSpot on Client Drafts.
- [ ] HubSpot sign-in and contact look-up are untested until the step above is done.

# Roadmap — 1325 Clinical RCM (pilot, test patients only)
## MedicalAngels.ai home monitoring — December 14, 2026
- [x] MedicalAngels.ai section inside Pilot Patients: monitoring dashboard, alerts (out of range and missed readings, with who responded and when) and a billing tracker (16 days of readings / 20 staff minutes, counts only); saved for made-up test patients only.
- [ ] Thomas: publish, sign in to the clinic workspace, open Pilot Patients → MedicalAngels.ai → Enroll a test patient → Load sample monitoring data, and click through it (the signed-in screens could not be opened by the build tool).
- [ ] Later, each needs its own go-ahead: teach Ask Kayla about the new section; connect real home devices, patient messages and real patients (waits on written vendor quotes, signed privacy agreements and attorney clearance).
## Rehearsal visit scribe — December 8, 2026
- [x] Add “Listen to visit” to the pilot visit-note editor: role-played visits for made-up test patients only, lines backed by exact words heard, clinician ticks lines into the unsaved draft; nothing stored, saved or signed automatically.
- [x] Server now confirms the test patient for every note and visit recording.
- [ ] Thomas: publish, then try one role-played visit with a microphone (signed-in recording could not be exercised by the build tool). Recording real visits waits on healthcare clearance.
## Approved athenahealth co-pilot — December 6, 2026
- [x] Add a side-by-side sandbox patient lookup and source-linked pre-visit briefing, with dated creatinine evidence and explicit missing/unavailable data; other labs and current visits remain outside this phase.
- [x] Preserve approved-member access, practice 195900, read-only requests and session-only content; no clinical recommendations, chart import or write-back.
- [x] Run focused tests, deploy the updated sandbox reader and verify desktop/mobile fictional network-stubbed selection/clear flows plus live anonymous denial; current official documentation could not be fetched, so endpoints/scopes were not expanded.
- [ ] Signed-in clinician sandbox lookup verification — blocked: no testing session can be minted for the externally managed account service.
- [x] Approved visit-history expansion: verified live Encounter/DocumentReference capabilities; added first-page read-only completed visits and note titles with source IDs, field stripping and explicit unavailable states.
- [x] Tested and deployed the expanded fictional sandbox flow; live seven-patient reads returned HTTP 200 with zero supplied entries; updated unsigned v8 form, excluded claims reads, and passed focused desktop/mobile network-stubbed screen checks.

- [x] 1. Insurance check (hand-recorded eligibility, rehearsal)
- [x] 2. Prior authorization tracker
- [x] 3. Patient cost estimate (Good Faith Estimate, local only)
- [x] 4. Filing deadline alerts on claims
- [x] 5. Billing reports (clean-claim, denial, collections, days to paid, by insurer/reason)
- [x] 6. Patient statements & appeal tracking
- Later (needs clearinghouse contract + BAA + attorney go-live): electronic eligibility, claim sending, payment files, card payments

## Approved fictional-patient pilot additions
- [x] Visit-completion work queue with assignees and due dates
- [x] Patient self-scheduling and cancellation waitlist in the linked tester portal
- [x] Fictional pre-visit check-in with staff review
- [x] Permission, fictional-only, booking-conflict and check-in merge tests; deployed anonymous-denial checks; isolated desktop/mobile screen-flow checks
- [ ] Signed-in clinician and linked-tester saved-flow verification — blocked: externally managed Supabase cannot supply a testing session here; no credentials requested or access bypassed

## Proposed athenahealth second pilot practice — December 7, 2026
- [x] Add Dr. Sharif Abdus-Salaam and El Paso Orthopaedic Surgery Group as a second proposed pilot practice alongside Ortho Spine America in specification v15; naming permission confirmed by Thomas, all three office locations included, and no signed authorization or production access implied.

## Approved confidential financing drafts
- [x] Prepare the $6,000 company-loan acknowledgment and repayment-note draft for counsel; leave unagreed interest and repayment terms open.
- [x] Prepare the royalty/equity deferral explanation with balanced risks, alternatives and sources.
- [x] Verify amounts and dates, inspect every PDF page, and deliver both confidential drafts in Files.

## Full-system audit — December 5, 2026
- [x] Run quick database security scan and start deep code security scan
- [x] Run all automated tests: 1,003 passed; one standalone-media/native test failed
- [x] Audit Clinical public gate and source; signed-in session and physical native devices unavailable
- [x] Audit Marketplace public search and payment/booking/refund source; no live charges or refunds attempted
- [x] Audit Kayla requests, schedules, and queues; confirmed rejected jobs, old pending events, duplicate discovery schedules, and provider quota pause
- [x] Audit public/mobile pages, published media, favicon, maps, and native routing source; no physical device test
- [x] Review 204 database checklist findings without weakening intentional public access
- [x] Receive the completed deep security scan: 53 findings, including six high-priority items
- [x] Owner approved repairing all confirmed issues from the first audit
- [x] Repair invoice payment permissions and transaction-error handling
- [x] Bind booking services to the selected active business service
- [x] Bind Apple notifications to the app, product, environment, and existing purchase records
- [x] Reject invalid refund amounts instead of treating them as full refunds
- [x] Repair Clinical native-app routing, token cleanup, and administrator retry behavior
- [x] Repair standalone media on iPhone/Android and execute the broader regression test
- [x] Expire 4,947 stale queue events without processing or deleting them; stop both duplicate three-minute schedules; deploy scheduled-job authorization support
- [ ] Update six schedules owned by `supabase_read_only_user` (jobs 6, 7, 8, 16, 25, 26) — blocked: database owner permission required; both migration and administrative SQL routes were rejected
- [x] Owner approved the second repair phase for all six newly reported high-priority security findings
- [x] Bind all three beta-invitation activation functions to the confirmed signed-in account and invitation; remove the Stays client-side activation fallback
- [x] Scope workflow-engine record changes to the authorized business, including both sides of business-to-business connections
- [x] Remove the unsafe custom password-reset sender and its callers; retain Supabase-generated reset links
- [x] Load Clinical patient and appointment fixtures only after server-verified approval; keep all data fictional
- [x] Verify the second security phase: 1,015 app tests, 23 targeted server tests, typechecks, live anonymous denials, deleted reset endpoint, and all six findings marked fixed
- [x] Deliver final evidence-based findings, limitations, and prioritized next steps

## Fresh security review — December 5, 2026
- [x] Read completed scan: 18 warnings, no critical findings
- [x] Repair all 18 email, access, logging, key and plan-limit findings; mark fixed through the security tool
- [x] Verify 1,015 app tests, nine focused server tests, saved database guards and public denial screens; deploy ten functions
- [x] Update the confidential repair report to v3, verify counts and inspect all eight pages; add to executive dossiers
- [ ] Signed-in checkout, private downloads, clinic membership and revoked-key flow checks — blocked: no test session can be minted for the externally managed account service
- [ ] Installed-phone voice verification — blocked: no physical device available

## Agentic team autonomy upgrades — December 8, 2026
- [x] Step 1: Kayla's Morning Briefing — prioritized daily email, Admin Dashboard page, repaired 6 AM schedule (had stopped July 25)
- [x] Step 2: Client Drafts — team prepares reply + next steps for enquiries, Founding Clinic and real business sign-ups; owner sends
- [x] Step 3: Reviewer — second-pass rule check on drafts and the briefing; one correction pass; Checked / Needs your eyes
- [x] Replace non-existent company addresses with Partner@1325.AI across site and outgoing emails
- [ ] Signed-in look at the two new Admin Dashboard pages — blocked: no admin test session available here
- [ ] Run Kayla scoreboard at /admin/kayla-scoreboard — owner action (new drafting channel uses Kayla's prompt)

## Full-system check before investor meeting — December 9, 2026
- [x] All 281 page addresses opened without a crash; 15 key pages checked on the live site; 1,033 app tests and 127 background-function tests pass (one test's clock reading corrected).
- [x] All 6 live Stripe payment receivers enabled and refusing unsigned calls; private functions refuse strangers; private tables closed; quick security scan clean.
- [x] Pitch deck corrected Dec 9: 46 claims + provisional wording, December 2026, $20,450/mo, $19–899/mo, 310 accounts, goals and Series A moved one year later; ask kept at $3M / $30M post-money (Thomas's choice).
- [ ] Thomas: add credits to the Perplexity web-search account (still refused: quota exceeded).
- [ ] Offer: switch off the embeddings refresh schedule (job 18) that has failed every run since April 15; nothing on the site uses it.
- [ ] One Stripe payment notice from about December 8 is still listed by Stripe as unconfirmed by one receiver; which one could not be seen from here.

## Fix-everything pass — December 9, 2026 (evening)
- [x] Mansa Stays: paid bookings now confirm (receiver was saving to fields that do not exist); host payout row recorded once per booking.
- [x] Directory: saved-businesses list created so the heart button works; B2B Marketplace totals load for signed-out visitors; missing background pattern added; signed-out /profile goes to sign-in.
- [x] Sixteen wrong-field saves corrected (email bounce list, recurring invoices, Kayla activity log and notifications, sponsor outreach log, commission report log, fraud alert resolve, Stays host reply and host application, preferences, support auto-reply); 12 functions redeployed.
- [x] Embeddings refresh schedule (job 18) switched off; failing since April 15 and unused.
- [ ] Thomas: add the Mansa Stays booking receiver's signing secret (STRIPE_VACATION_WEBHOOK_SECRET) — Stripe refuses delivery to it until then.
- [ ] Thomas: add credits to the Perplexity web-search account.
- [ ] Decision needed (money paths, not changed): Stays host payout account link saves to fields that do not exist; QR payment loyalty record is never saved; Susu payout-received mark is never saved; Kayla first welcome chat message is never saved.
- [ ] Nine old schedules owned by the database's read-only account still cannot be edited from here.
- [x] Wider scan (Dec 9, late): Kayla's look-ups for reviews, loyalty points, bookings and at-risk customers corrected; community feed, loyalty history, karma leaderboard, business alerts, onboarding check, booking reminders, review analysis and Kayla's welcome chat corrected; 10 more functions redeployed. Run the Kayla scoreboard (Kayla's grounding changed).
- [ ] Still reading or saving in places that do not exist (not changed, mostly admin reports and older helpers): admin sales-agent/export/AI analytics screens, sponsor click and view counters, ambassador download counter, business value tracker, commission report, weekly health email, notification digest, material recommendations, Kayla credit/investment readiness expense and invoice look-ups, records list.

## Fox Rothschild engagement — December 16, 2026
- [x] Reply drafted in Files (fox-rothschild-reply.md) with company name, address, Owner(s) = Thomas D. Bowling 100% owner, email, phone, preferred contact = email; corporate documents deferred to a follow-up.
- [ ] Thomas: send the reply to David DiGiacomo (cc Clarence Smith), then gather and send articles of incorporation, bylaws, EIN confirmation, and shareholder/operating records.

## Team page — Nikki McCreary, December 20, 2026
- [x] Nikki McCreary added to the leadership grid as VP of Public Relations, photo re-composited onto the team's navy backdrop.
- [ ] Thomas: review the drafted experience summary on her card and send the real background when ready.

## GPT-6.3 Astra upgrade — December 22, 2026
- [x] Confirm workspace model access and owner approval for live deployment.
- [x] Upgrade shared premium calls; three Deno regression tests and a real GPT-6.3 Astra arithmetic request passed.
- [x] The ten functions importing kayla-deep were deployed from the main project (Dec 22, evening); three regression tests re-run and passed.
- [ ] Thomas: run the full test on the Kayla scoreboard (/admin/kayla-scoreboard) and compare with Dec 18 (98.7 average, 94 of 95 passed; premium answers averaged 95.0). It cannot be started by the build tool.

## Voice Front Desk rehearsal — December 22, 2026
- [x] Add a guided practice call with Dr. John Atwater, illustrative slots, review-before-confirmation, change and reset.
- [x] Add opt-in device speech with stop/exit cleanup, no microphone or real patient intake.
- [x] Show the shared rehearsal on the private demo Dashboard and workspace Schedule; 12 focused/regression tests pass and isolated desktop/mobile browser interactions pass. Real signed-in browser access and audible device voice were not checked.

## Selected security fixes — December 23, 2026
- [x] Booking/tester log redaction; map popup encoding; explicit insights permission; account-private supplier cache; current-admin digests/preferences; suspension self-management blocked; image-audit pass-code removed. Verified live lead/subscriber write restrictions already close the two stale findings.
- [ ] Member invitation recipient/content restriction: awaits Thomas's choice before changing whom members can invite or removing their personal note. Current invitation controls preserved; members cannot reset a sent invitation.

## International Clinical pilot preparation — December 23, 2026
- [x] Review official Belize Act text, including section 23(2) cloud-storage exception and section 97 commencement; label current commencement and healthcare/facility requirements unverified.
- [x] Review live real-patient locks, clinic policies and focused clinical data paths without reading real records or changing access; wider vendor/log/device verification remains a launch prerequisite.
- [x] Prepare confidential clinic authorization, patient-information, consent-review, incident and stop-pilot drafts plus a blank results scorecard in Files.
- [x] 96 tests across 10 files pass; browser-checked published application, empty-form refusal and private entry without Sentry/PostHog traffic. Signed-in and physical-device flows unavailable, explicitly documented.
- [ ] Clinic-specific activation — held: actual clinic authorization, applicable requirements and separate live-launch approval are unconfirmed. No real-patient access changes authorized.

# Admin Dashboard organization — December 24, 2026
- [x] Share six navigation groups across the sidebar, section views and tool search; retain all existing destinations and guards.
- [x] Replace the long home catalogue with daily priorities, briefing, quick access and revenue snapshot; preserve address-based navigation.
- [x] Verify search, section navigation, refresh and compact layout with real controls in a network-stubbed browser; four focused tests passed.
- [ ] Signed-in live Admin Dashboard verification — unavailable: external Supabase accounts cannot receive a testing session here.

## No Green Thumb documentary opening — December 26, 2026
- [x] Thomas approved the opening script and the voice used in “1325.ai: Ultimate Deep Dive (Founder Intro Edition)”; located its existing scene voice reference.
- [x] One short HeyGen video-workflow voice test — Thomas approved one attempt; completed with the exact selected voice reference, a neutral title card and “My name is Thomas D. Bowling.” Transcript and playable audio/video checked; saved in Files. HeyGen balance changed from 3,547 to 3,546 credits. No replacement voice, new clone, retries or full-film generation. Thomas’s listening approval remains separate from successful rendering.
- [x] Approved 60-second opening sample — one approved HeyGen narration take and six local private-review scenes completed. Exact script/subtitles checked, every one-second frame grid inspected, and 60-second 1080p H.264/AAC playback format verified. Saved in Files with supplied portrait/product visuals and labeled Walmart email-text excerpt; HeyGen balance changed from 3,546 to 3,545. No full film or public release authorized.

## Approved full No Green Thumb documentary — December 26, 2026
- [x] Owner approved all four chapters, one narration take each, using the selected voice and private-review style; public release remains unapproved.
- [x] Prepared evidence-grounded narration and submitted four HeyGen jobs; original recordings and settlement communications excluded.
- [x] Downloaded all four narration takes; subtitle words exactly match all four prepared scripts. HeyGen balance changed from 3,545 to 3,541.
- [x] Completed all four chapter renders and two-part assembly; repaired zero-length provider subtitle cues without new narration. Inspected every chapter shot at start/middle/end, checked both complete files for decoding errors and verified 1080p H.264/AAC. Saved Part 1 (6:57), Part 2 (7:25) and the private review script in Files and added them to the existing case collection (collection indexing pending at addition). Total runtime 14:22. No further paid takes or public release authorized.
- [ ] Public release remains held for Thomas's separate approval, independent counsel review and a fair opportunity for the other side to respond; the delivered cut is private review only.

## No Green Thumb visual podcast sample — December 26, 2026
- [x] Rendered and verified the two-minute 1080p private preview with African American fictional co-host portraits, original two-voice audio and qualified evidence graphics; frame grid inspected, complete decode passed and audio checksum matched by the renderer. Added to the case collection (ready). Still portraits, no lip sync; source claims and abrupt excerpt ending require review before a full cut. No HeyGen generation or public release.
- [ ] Full two-part visual podcast and public release: held for sample approval, review of unsupported audio claims, independent counsel review and separate release approval.

## Approved HeyGen talking-host episodes — December 26, 2026
- [x] Thomas approved the talking-host sample, studio and Wade/Janet voices, then requested rendering both expanded 22-minute episodes; submitted each once with the reviewed dialogue and private settlement correspondence excluded.
- [x] Prepared and visually inspected sixteen title/context cards; verified the 256-, 12- and 375-day timeline intervals.
- [x] Both HeyGen takes completed and downloaded; sampled host frames inspected. Source durations: 18:10.68 and 18:00.08. Never resubmit to check progress.
- [x] Final edits completed and saved in Files: each is 22:00 (1320.021 seconds container duration), 1080p H.264/AAC, with 20:00 host dialogue and 2:00 title/evidence cards. Inspected every section midpoint, opening and closing frames; all fifteen sections have aligned audio/video durations.
- [x] Complete audio/video decode verification passed for both episodes with no reported errors; full human listening and independent factual/legal review remain separate from these technical checks.
- [ ] Public release remains separate: requires Thomas's approval, independent counsel review and fair response opportunity; no original Amazon notification or verified sales/loss records supplied.

## Patent claim gap audit v2 — December 28, 2026
- [x] v2 supplement PDF built from four investigator reviews and saved in Files (not in the project).
- [ ] Waiting on Thomas: send the supplement and reply to Ms. Allgaier.
- [x] Patent Portfolio Master Dossier (367 pages after the Dec 28 recheck, both provisionals A to Z with Exhibits A–L) saved in Files (not in the project).
- [ ] Waiting on Thomas: find counsel's September 2, 2026 email attachments (the submitted files) or obtain the as-filed 64/146,603 documents from counsel; the board then compares them with the draft copies.

# International Pilot Program — pre-launch test (December 30, 2026)
- [x] Automatic checks (780), live page checks, anonymous-denial checks, a cancelled dry run of the 30-day access rules and of a new doctor's whole journey (clinic, samples, patient, note sign/lock, visit, prescription, lab, claim, expiry) — all passed; nothing was saved.
- [x] Full retest on the evening of December 30 (second run): 1,095 app checks and 73 service checks passed; both cancelled dry runs (30-day access rules; a new doctor's whole journey, 37 steps) passed; signup page and emailed-link walkthrough passed on desktop and phone; outsiders refused everywhere; live site carries the 30-day approve button; no test rows left behind; no real patients. Nothing in the app was changed.
- [ ] Thomas: morning rehearsal with his own second email (sign up → approve with the 30-day button in the Admin Dashboard → open link → Open Pilot Patients → emailed code → clinic → sample patients). Signed-in screens, real email delivery, microphone and video could not be exercised by the build tool; Thomas declined a self-approved test doctor.
- [ ] Offer to Thomas (needs his go): the Approve button inside the request email gives a Pilot Doctor only forty minutes and cannot be raised to 30 days until that visit ends — add a 30-day reminder to that email and allow raising an approved Pilot Doctor to 30 days at any time.
- [ ] Offer to Thomas: wording clean-ups a pilot doctor sees — "INVESTOR DEMO" banner on the first screen, "29 days left" on day one, "about 15 minutes" on the signup page, and the staff-invite confidentiality screen still mentioning a name watermark.
- [ ] Thomas: Partner@1325.AI is on the email service's blocked list, so Kayla's Morning Briefing has not been delivered since at least December 9; the Weekly Health email also bounces. Not part of the pilot path (pilot mail uses Thomas@1325.ai, last delivered December 8).

# No Green Thumb — financial document update (December 31, 2026)
- [x] Update investor dossier, all financial exhibits and supplier RFQ using $8,000 per 1,000 liters; distinguish production cost from delivered cost and full profit.
- [x] Double-check calculations and visually inspect every revised PDF page; save new versions and add them to the existing executive collection.
