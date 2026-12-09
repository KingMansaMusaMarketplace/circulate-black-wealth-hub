// kayla-projects
// Larger jobs done in steps for the owner: plan, do each step, check, report.
// Every run does ONE step and then asks for the next, so no single run is long.
// The team never sends, publishes, charges or approves anything from a project.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { z } from "https://esm.sh/zod@3.23.8";
import { requireAdminOrCron, authErrorResponse } from "../_shared/auth-guard.ts";
import { buildKaylaSystemPrompt } from "../_shared/kayla-brain.ts";
import { runDeepJsonReport } from "../_shared/kayla-deep.ts";
import { webSearch } from "../_shared/kayla-grounding.ts";
import { logHandoff } from "../_shared/kayla-handoffs.ts";
import { chicagoDate } from "../_shared/morning-briefing.ts";
import { loadCompanyLibrary } from "../_shared/company-library.ts";
import { reviewText, rewriteReasons } from "../_shared/kayla-reviewer.ts";
import { agentOutcomeLessons, recordWorkDecision } from "../_shared/agent-outcomes.ts";
import {
  DELIVERABLE_MAX, PLAN_SCHEMA, PROJECT_DAILY_CAP, STEP_OUTPUT_MAX, TEXT_SCHEMA,
  cleanPlan, collectSources, fallbackPlan, finishPrompt, isStalled, lookupNotes, nextAction, planPrompt, stepPrompt,
  type ProjectStep,
} from "../_shared/project-rules.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-csrf-token, x-cron-secret",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), goal: z.string().trim().min(20).max(1500), forClient: z.boolean().default(false) }),
  z.object({ action: z.literal("run"), projectId: z.string().uuid() }),
  z.object({ action: z.literal("retry"), projectId: z.string().uuid() }),
  z.object({
    action: z.literal("decide"), projectId: z.string().uuid(),
    decision: z.enum(["approved", "dismissed"]), reason: z.string().trim().max(300).optional(),
  }),
]);

async function ask<T>(prompt: string, schema: Record<string, unknown>, name: string): Promise<T | null> {
  const key = Deno.env.get("LOVABLE_API_KEY");
  if (!key) return null;
  const { result } = await runDeepJsonReport<T>({ prompt, schema, schemaName: name, lovableApiKey: key, effort: "low", label: "team-project" });
  return result ?? null;
}

/** Do the next single piece of work. Returns true when another run is needed. */
async function advance(admin: any, projectId: string): Promise<boolean> {
  const { data: p } = await admin.from("kayla_projects")
    .select("id, goal, for_client, status, steps, current_step, attempts, step_started_at").eq("id", projectId).maybeSingle();
  if (!p) return false;
  const action = nextAction(p);
  if (action === "none") return false;
  if (action === "fail") {
    await admin.from("kayla_projects").update({
      status: "failed", step_started_at: null,
      note: "The team stopped after too many attempts. Choose “Try again” to restart it.",
    }).eq("id", p.id).in("status", ["planning", "running"]);
    return false;
  }
  if (!isStalled(p.step_started_at)) return false; // another run is on this step

  // Claim the step: only one run wins, because the attempt number must still match.
  const { data: claimed } = await admin.from("kayla_projects")
    .update({ step_started_at: new Date().toISOString(), attempts: p.attempts + 1 })
    .eq("id", p.id).eq("attempts", p.attempts).in("status", ["planning", "running"]).select("id").maybeSingle();
  if (!claimed) return false;

  const steps = (p.steps ?? []) as ProjectStep[];
  const base = buildKaylaSystemPrompt({ compact: true }) + await loadCompanyLibrary(admin, { includeInternal: !p.for_client });
  const save = (patch: Record<string, unknown>) =>
    admin.from("kayla_projects").update({ ...patch, step_started_at: null }).eq("id", p.id).in("status", ["planning", "running"]);

  if (action === "plan") {
    const proposed = cleanPlan(await ask(base + planPrompt(p.goal, p.for_client), PLAN_SCHEMA, "project_plan"));
    const plan = proposed ?? fallbackPlan();
    await save({
      title: plan.title, steps: plan.steps, current_step: 0, status: "running",
      note: proposed ? null : "The team could not write its own plan, so a standard two-step plan was used.",
    });
    return true;
  }

  if (action === "step") {
    const i = p.current_step;
    const step = { ...steps[i] };
    if (step.kind === "lookup") {
      try {
        const found = lookupNotes(await webSearch(step.instruction.slice(0, 300)));
        step.output = found.output; step.sources = found.sources;
        step.status = found.output ? "done" : "skipped";
      } catch (_e) {
        step.status = "skipped"; step.output = "";
      }
    } else {
      const written = await ask<{ text: string }>(base + stepPrompt(p.goal, p.for_client, steps, i), TEXT_SCHEMA, "project_step");
      const text = String(written?.text ?? "").trim().slice(0, STEP_OUTPUT_MAX);
      step.output = text; step.status = text ? "done" : "skipped";
    }
    const next = steps.map((s, idx) => (idx === i ? step : s));
    await save({ steps: next, current_step: i + 1 });
    return true;
  }

  // finish: assemble, then the reviewer checks it; one correction pass.
  if (!steps.some((s) => s.kind === "write" && s.status === "done")) {
    await save({ status: "failed", note: "The team could not complete any written step. Choose “Try again”." });
    return false;
  }
  const kind = p.for_client ? "client" : "internal";
  const lessons = await agentOutcomeLessons(admin, "Kayla");
  const write = async (corrections: string[] = []) => {
    const r = await ask<{ text: string }>(base + finishPrompt(p.goal, p.for_client, steps, corrections) + lessons, TEXT_SCHEMA, "project_result");
    return String(r?.text ?? "").trim().slice(0, DELIVERABLE_MAX);
  };
  let text = await write();
  if (!text) {
    await save({ status: "failed", note: "The team could not assemble the finished work. Choose “Try again”." });
    return false;
  }
  let review = reviewText(text, kind);
  let sentBack = false;
  const reasons = rewriteReasons(review);
  if (reasons.length) {
    sentBack = true;
    const second = await write(reasons);
    if (second) {
      const secondReview = reviewText(second, kind);
      if (rewriteReasons(secondReview).length < reasons.length) { text = second; review = secondReview; }
    }
  }
  const skipped = steps.filter((s) => s.status === "skipped").map((s) => s.title);
  await save({
    deliverable: review.text,
    sources: collectSources(steps),
    review: { status: review.status, issues: review.issues, rulesRun: review.rulesRun, sentBack },
    status: review.status === "checked" && skipped.length === 0 ? "ready" : "needs_eyes",
    note: skipped.length ? `These steps could not be completed: ${skipped.join("; ")}.` : null,
  });
  await logHandoff(admin, { from_agent: "Kayla", to_agent: "Reviewer", reason: "Team project finished", channel: "team-project" });
  return false;
}

/** Ask this function for the next step. The reply comes back at once; the work runs behind it. */
async function kick(projectId: string) {
  try {
    await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/kayla-projects`, {
      method: "POST",
      headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "run", projectId }),
    });
  } catch (e) {
    console.warn("kayla-projects: next step not requested:", (e as Error).message);
  }
}

function inBackground(admin: any, projectId: string) {
  const work = (async () => {
    try {
      if (await advance(admin, projectId)) await kick(projectId);
    } catch (e) {
      console.error("kayla-projects step failed:", (e as Error).message);
      await admin.from("kayla_projects").update({ step_started_at: null }).eq("id", projectId).in("status", ["planning", "running"]);
    }
  })();
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(work); else work.catch(() => {});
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
    if (body.action === "run") {
      inBackground(admin, body.projectId);
      return json({ ok: true, status: "working" }, 202);
    }

    // Everything else is an administrator's own click.
    if (!isAdminUser) return json({ error: "Administrator sign-in required" }, 403);

    if (body.action === "create") {
      const dayStart = new Date(`${chicagoDate()}T00:00:00-06:00`).toISOString();
      const { count } = await admin.from("kayla_projects").select("id", { count: "exact", head: true }).gte("created_at", dayStart);
      if ((count ?? 0) >= PROJECT_DAILY_CAP) {
        return json({ error: `The team takes ${PROJECT_DAILY_CAP} projects a day. Please start this one tomorrow.` }, 429);
      }
      const { data: created, error } = await admin.from("kayla_projects")
        .insert({ goal: body.goal, for_client: body.forClient, created_by: auth.userId }).select("id").maybeSingle();
      if (error || !created) return json({ error: "The project could not be started." }, 500);
      inBackground(admin, created.id);
      return json({ ok: true, id: created.id }, 201);
    }

    if (body.action === "retry") {
      const { data: p } = await admin.from("kayla_projects").select("id, steps").eq("id", body.projectId).eq("status", "failed").maybeSingle();
      if (!p) return json({ error: "Only a stopped project can be tried again." }, 409);
      const hasPlan = Array.isArray(p.steps) && p.steps.length > 0;
      await admin.from("kayla_projects")
        .update({ status: hasPlan ? "running" : "planning", attempts: 0, step_started_at: null, note: null })
        .eq("id", p.id).eq("status", "failed");
      inBackground(admin, p.id);
      return json({ ok: true });
    }

    // decide
    const from = body.decision === "approved" ? ["ready", "needs_eyes"] : ["ready", "needs_eyes", "failed", "planning", "running"];
    const { data: d } = await admin.from("kayla_projects")
      .update({ status: body.decision, owner_note: body.reason ?? null, decided_by: auth.userId, decided_at: new Date().toISOString() })
      .eq("id", body.projectId).in("status", from).select("id, deliverable").maybeSingle();
    if (!d) return json({ error: "This project was already decided." }, 409);
    if (d.deliverable) {
      await recordWorkDecision(admin, {
        agents: ["Kayla"], workType: "project", workLabel: "team project", sourceTable: "kayla_projects", sourceId: d.id,
      }, body.decision, body.decision === "dismissed" ? body.reason : null);
    }
    return json({ ok: true, status: body.decision });
  } catch (e) {
    console.error("kayla-projects error:", (e as Error).message);
    return json({ error: "Something went wrong with the project." }, 500);
  }
});
