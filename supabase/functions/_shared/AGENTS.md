# Kayla shared modules
- Kayla text chats run `_shared/kayla-harm-stages.ts` before any AI call (SAFE: rules decide); tiers 3–4 send fixed words with no AI and kayla_safety_events keeps labels only. Change rules with their test.
- Kayla chat privacy lives in `_shared/kayla-chat-privacy.ts` + `kayla_chat_preferences`: saved Memory Off wins, requests may only turn memory off, unreadable settings mean off; every signed-in channel skips saving/recall and handoff words when off. The 18+ check is a self-declared, account-stamped confirmation in the chat screens, not a server block, so older bundled iPhone builds keep working.

# Owner briefing, client drafts and reviewer
- Kayla's Morning Briefing reuses the single daily-ops-digest job and `_shared/morning-briefing.ts` (counts only, failed reads are unknown, Chicago calendar day); the dashboard page refreshes with send:false, so there is one email a day and no second schedule.
- Client drafts (`kayla-client-intake`, `kayla_client_drafts`) are prepared one per insert trigger via Kayla's shared brain, capped per day in `_shared/client-intake-rules.ts`, and never emailed by the system; decisions go through the function, not table writes, so nothing reaches a client without the owner.
- Everything the team prepares for the owner passes `_shared/kayla-reviewer.ts` (owner's standing wording rules, one rewrite pass) before it is shown; add new standing rules there with a test rather than in prompts.
- Scheduled jobs call functions with the vault CRON_SECRET in `x-cron-secret` and are created by the database owner; each job files a `kayla_agent_reports` row and is listed in `WATCHED_JOBS` (morning-briefing.ts) so the briefing flags a job that goes quiet. Jobs carrying a stored key stop silently when that key is retired.
