# Roadmap — 1325 Clinical RCM (pilot, test patients only)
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
- [ ] Bind all three beta-invitation activation functions to the confirmed signed-in account and invitation
- [ ] Scope workflow-engine record changes to the authorized business
- [ ] Require verified authority and a safe same-site destination for password-reset emails
- [ ] Protect the private Clinical sample-demo materials without exposing real patient data
- [ ] Verify the second security phase and manage the six resolved scan findings
- [ ] Deliver final evidence-based findings, limitations, and prioritized next steps
