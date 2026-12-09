// kayla-client-intake
// Prepares a draft email + next-step checklist for the owner when a real person
// signs up or writes in. Drafts only: this function never emails a client.
// Called by a database trigger (one item per event) or by an administrator.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { z } from "https://esm.sh/zod@3.23.8";
import { requireAdminOrCron, authErrorResponse } from "../_shared/auth-guard.ts";
import { buildKaylaSystemPrompt } from "../_shared/kayla-brain.ts";
import { runDeepJsonReport } from "../_shared/kayla-deep.ts";
import { logHandoff } from "../_shared/kayla-handoffs.ts";
import { chicagoDate } from "../_shared/morning-briefing.ts";
import { reviewText, rewriteReasons, type ReviewKind, type ReviewResult } from "../_shared/kayla-reviewer.ts";
import {
  BACKLOG_BATCH, DAILY_DRAFT_CAP, buildIntakeContext, checklistFor, draftingTask, fallbackDraft,
  isSubstantive, parseAiDraft, signatureFor, teamFor, type IntakeContext, type SourceType,
} from "../_shared/client-intake-rules.ts";
import { loadCompanyLibrary } from "../_shared/company-library.ts";
import { agentOutcomeLessons, recordDraftDecision } from "../_shared/agent-outcomes.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-csrf-token, x-cron-secret",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const SOURCE = z.enum(["business_signup", "contact_enquiry", "founding_clinic"]);
// The owner's optional reason for not using a draft; the team learns from it.
const Reason = z.string().trim().max(300).optional();
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prepare"), sourceType: SOURCE, sourceId: z.string().uuid() }),
  z.object({ action: z.literal("prepare_waiting") }),
  z.object({ action: z.literal("redo"), draftId: z.string().uuid(), reason: Reason }),
  z.object({ action: z.literal("decide"), draftId: z.string().uuid(), decision: z.enum(["approved", "dismissed"]), reason: Reason }),
]);

const TABLES: Record<SourceType, { table: string; columns: string }> = {
  contact_enquiry: { table: "contact_submissions", columns: "id, name, email, subject, message, inquiry_type" },
  founding_clinic: { table: "hc_founding_clinics", columns: "id, clinic_name, country, contact_name, email, practice_type, clinician_count, letter_of_intent" },
  business_signup: { table: "businesses", columns: "id, name, business_name, email, category, city, state, listing_type, listing_status" },
};

const DRAFT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["subject", "body"],
  properties: { subject: { type: "string" }, body: { type: "string" } },
};

/** One drafting request through Kayla's shared brain. Null means the team could not personalise it. */
async function writeDraft(ctx: IntakeContext, corrections: string[] = [], lessons = "", library = ""): Promise<{ subject: string; body: string } | null> {
  const key = Deno.env.get("LOVABLE_API_KEY");
  if (!key) return null;
  const redo = corrections.length
    ? `\n\nYour previous draft was sent back by the reviewer. Write it again and fix every point:\n${corrections.map((c) => `- ${c}`).join("\n")}`
    : "";
  const { result } = await runDeepJsonReport<{ subject: string; body: string }>({
    prompt: buildKaylaSystemPrompt({ compact: true }) + library + draftingTask(ctx) + lessons + redo,
    schema: DRAFT_SCHEMA,
    schemaName: "client_draft",
    lovableApiKey: key,
    effort: "low",
    label: "client-intake",
  });
  return result ? parseAiDraft(JSON.stringify(result)) : null;
}

/** Prepare (or re-prepare) one draft. `automatic` runs respect the daily cap and pause. */
async function prepareOne(admin: any, sourceType: SourceType, sourceId: string, automatic: boolean, redo = false) {
  const { data: existing } = await admin.from("kayla_client_drafts")
    .select("id, status").eq("source_type", sourceType).eq("source_id", sourceId).maybeSingle();
  if (existing && !redo && existing.status !== "not_prepared") return { skipped: "already prepared", id: existing.id };
  if (existing && ["approved", "dismissed"].includes(existing.status)) return { skipped: "already decided", id: existing.id };

  const src = TABLES[sourceType];
  const { data: row, error } = await admin.from(src.table).select(src.columns).eq("id", sourceId).maybeSingle();
  if (error || !row) return { error: "source not found" };

  const ctx = buildIntakeContext(sourceType, row);
  const base = {
    source_type: sourceType, source_id: sourceId,
    client_name: ctx.clientName || null, client_email: ctx.clientEmail || null, client_message: ctx.clientMessage || null,
    checklist: checklistFor(ctx),
  };

  // Guard for automatic runs: the daily cap. An administrator's click is a fresh request.
  let hold: string | null = null;
  if (!isSubstantive(ctx)) hold = "The message is too short for the team to draft a reply.";
  if (!hold && automatic) {
    if (!hold) {
      const dayStart = new Date(`${chicagoDate()}T00:00:00-06:00`).toISOString();
      const { count: today } = await admin.from("kayla_client_drafts").select("id", { count: "exact", head: true }).gte("created_at", dayStart);
      if ((today ?? 0) >= DAILY_DRAFT_CAP) hold = `Daily limit of ${DAILY_DRAFT_CAP} automatic drafts reached. Choose “Prepare again” to draft this one.`;
    }
  }
  if (hold) {
    const { data: saved } = await admin.from("kayla_client_drafts")
      .upsert({ ...base, status: "not_prepared", note: hold, team: [] }, { onConflict: "source_type,source_id" }).select("id").maybeSingle();
    return { id: saved?.id, status: "not_prepared" };
  }

  const kind: ReviewKind = sourceType === "founding_clinic" ? "clinic" : "client";
  const SPLIT = "\n\n§§\n\n";
  const check = (d: { subject: string; body: string }): ReviewResult =>
    reviewText(`${d.subject}${SPLIT}${d.body.trim()}\n\n${signatureFor(ctx.sendFrom)}`, kind);

  // Pass 1: the draft. Pass 2: the reviewer. A failed draft goes back once for correction.
  // Kayla reads her own results (owner decisions and what followed) before writing.
  const lessons = await agentOutcomeLessons(admin, "Kayla");
  // Drafts reach clients, so only the approved public library entries are shared.
  const library = await loadCompanyLibrary(admin);
  let written = await writeDraft(ctx, [], lessons, library);
  const personalised = !!written;
  let review = check(written ?? fallbackDraft(ctx));
  let sentBack = false;
  if (written) {
    const reasons = rewriteReasons(review);
    if (reasons.length) {
      sentBack = true;
      const second = await writeDraft(ctx, reasons, lessons, library);
      if (second) {
        const secondReview = check(second);
        if (rewriteReasons(secondReview).length < reasons.length) { written = second; review = secondReview; }
      }
    }
  }
  const [subject, body] = review.text.split(SPLIT);
  const note = personalised ? null : "Standard wording used — the team could not personalise this one.";
  const team = [...teamFor(personalised)];
  if (sentBack) team.splice(2, 0, "Reviewer sent it back once for correction");

  const { data: saved, error: saveError } = await admin.from("kayla_client_drafts").upsert({
    ...base, subject, draft_body: body, team,
    status: review.status === "checked" ? "ready" : "needs_eyes", note,
    review: { status: review.status, issues: review.issues, rulesRun: review.rulesRun, sentBack },
  }, { onConflict: "source_type,source_id" }).select("id").maybeSingle();
  if (saveError) return { error: "could not save draft" };

  await logHandoff(admin, { from_agent: "Client Intake", to_agent: "Kayla", reason: `New ${sourceType.replace("_", " ")} draft`, channel: "client-intake" });
  return { id: saved?.id, status: review.status === "checked" ? "ready" : "needs_eyes", personalised };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = await requireAdminOrCron(req, corsHeaders);
  if (!auth.authenticated) return authErrorResponse(auth, corsHeaders);
  const isAdminUser = auth.userId !== "cron" && auth.userId !== "service";

  let raw: unknown;
  try { raw = await req.json(); } catch { return json({ error: "Invalid request" }, 400); }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    if (body.action === "prepare") {
      return json(await prepareOne(admin, body.sourceType, body.sourceId, !isAdminUser));
    }

    // The remaining actions are an administrator's own click.
    if (!isAdminUser) return json({ error: "Administrator sign-in required" }, 403);

    if (body.action === "redo") {
      const { data: d } = await admin.from("kayla_client_drafts").select("id, source_type, source_id, team, status, draft_body").eq("id", body.draftId).maybeSingle();
      if (!d) return json({ error: "Draft not found" }, 404);
      // Sending a written draft back is a result the team learns from; record it before the rewrite.
      if (d.draft_body && ["ready", "needs_eyes"].includes(d.status)) {
        await recordDraftDecision(admin, d as any, "redone", body.reason);
      }
      return json(await prepareOne(admin, d.source_type as SourceType, d.source_id, false, true));
    }

    if (body.action === "decide") {
      const { data: d } = await admin.from("kayla_client_drafts")
        .update({ status: body.decision, decided_by: auth.userId, decided_at: new Date().toISOString() })
        .eq("id", body.draftId).in("status", ["ready", "needs_eyes", "not_prepared"])
        .select("id, source_type, source_id, team, draft_body").maybeSingle();
      if (!d) return json({ error: "This draft was already decided." }, 409);
      if (d.draft_body) await recordDraftDecision(admin, d as any, body.decision, body.decision === "dismissed" ? body.reason : null);
      if (body.decision === "approved" && d.source_type === "contact_enquiry") {
        await admin.from("contact_submissions")
          .update({ status: "responded", responded_at: new Date().toISOString(), responded_by: auth.userId })
          .eq("id", d.source_id).eq("status", "pending");
      }
      return json({ ok: true, status: body.decision });
    }

    // prepare_waiting: enquiries and clinic sign-ups that arrived before drafts existed. Bounded per click.
    const { data: have } = await admin.from("kayla_client_drafts").select("source_type, source_id").limit(1000);
    const seen = new Set((have ?? []).map((r: any) => `${r.source_type}:${r.source_id}`));
    const [{ data: enquiries }, { data: clinics }] = await Promise.all([
      admin.from("contact_submissions").select("id").eq("status", "pending").order("created_at", { ascending: false }).limit(50),
      admin.from("hc_founding_clinics").select("id").order("created_at", { ascending: false }).limit(50),
    ]);
    const waiting: Array<[SourceType, string]> = [
      ...(enquiries ?? []).map((r: any) => ["contact_enquiry", r.id] as [SourceType, string]),
      ...(clinics ?? []).map((r: any) => ["founding_clinic", r.id] as [SourceType, string]),
    ].filter(([t, id]) => !seen.has(`${t}:${id}`));
    const batch = waiting.slice(0, BACKLOG_BATCH);
    const results = [];
    for (const [t, id] of batch) results.push(await prepareOne(admin, t, id, false));
    return json({ ok: true, prepared: results.length, remaining: waiting.length - batch.length });
  } catch (e) {
    console.error("kayla-client-intake error:", (e as Error).message);
    return json({ error: "Something went wrong preparing the draft." }, 500);
  }
});
