// kayla-model-check
// Four times a year (and whenever the owner asks) a newer AI model is tried on the same
// scoreboard questions as the model Kayla uses now. The result waits for the owner: a model
// is switched only by the owner's click, and only when it scored better (or the same while
// the model in use is being retired). The premium brain and the Clinical guide are untouched.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { z } from "https://esm.sh/zod@3.23.8";
import { listModels } from "npm:@lovable.dev/ai-gateway@0.1.22";
import { requireAdminOrCron, authErrorResponse } from "../_shared/auth-guard.ts";
import {
  CANDIDATES_SHOWN, MIN_PAIRED, MODELS_SETTING_KEY, RUN_STALL_MINUTES, SEATS, SEAT_LABEL, TRIALS_PER_DAY,
  clearModelCache, isModelId, judgeTrial, modelStanding, modelsFromSetting, pickCandidates, pickTrialCases, switchOffered,
  type CatalogModel, type Seat,
} from "../_shared/kayla-models.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-csrf-token, x-cron-secret",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const SeatSchema = z.enum(["quick", "deep"]);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("overview") }),
  z.object({ action: z.literal("advance") }),
  z.object({ action: z.literal("quarterly") }),
  z.object({ action: z.literal("start"), seat: SeatSchema, candidate: z.string().max(120) }),
  z.object({ action: z.literal("decide"), trialId: z.string().uuid(), decision: z.enum(["switch", "decline"]) }),
  z.object({ action: z.literal("undo"), seat: SeatSchema }),
]);

const TRIAL_COLS = "id, seat, current_model, candidate_model, source, status, case_ids, baseline_run_id, candidate_run_id, verdict, summary, note, decision, decided_at, created_at, updated_at";

async function catalog(): Promise<CatalogModel[] | null> {
  try {
    const list = await listModels();
    // Only a list that includes this workspace's own access says what can really be used here.
    if (list.workspace_models !== "included") return null;
    return (list.data ?? []) as unknown as CatalogModel[];
  } catch (e) {
    console.warn("model list unavailable:", (e as Error).name);
    return null;
  }
}

async function readSetting(admin: any) {
  const { data, error } = await admin.from("system_settings").select("setting_value").eq("setting_key", MODELS_SETTING_KEY).maybeSingle();
  if (error) throw new Error("The saved model choice could not be read.");
  return modelsFromSetting(data?.setting_value);
}

async function triedFor(admin: any, seat: Seat, current: string): Promise<string[]> {
  const { data } = await admin.from("kayla_model_trials").select("candidate_model")
    .eq("seat", seat).eq("current_model", current).neq("status", "failed");
  return (data ?? []).map((r: any) => r.candidate_model);
}

async function startRun(body: Record<string, unknown>): Promise<string | null> {
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  try {
    const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/kayla-benchmark`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}`, "x-internal-continue": serviceKey },
      body: JSON.stringify({ kind: "model_trial", ...body }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && typeof data?.run_id === "string" ? data.run_id : null;
  } catch {
    return null;
  }
}

const fail = (admin: any, id: string, note: string) =>
  admin.from("kayla_model_trials").update({ status: "failed", note }).eq("id", id);

/** Start the oldest waiting comparison, if none is in progress. */
async function startNext(admin: any) {
  const { data: active } = await admin.from("kayla_model_trials").select("id").in("status", ["baseline", "candidate"]).limit(1);
  if (active?.length) return;
  const { data: next } = await admin.from("kayla_model_trials").select(TRIAL_COLS).eq("status", "queued")
    .order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (!next) return;
  // Claim it: a unique index allows only one comparison in progress.
  const { data: claimed } = await admin.from("kayla_model_trials").update({ status: "baseline" })
    .eq("id", next.id).eq("status", "queued").select("id").maybeSingle();
  if (!claimed) return;
  const runId = await startRun({ case_ids: next.case_ids, label: `Model check: ${SEAT_LABEL[next.seat as Seat]}, model in use` });
  if (!runId) { await fail(admin, next.id, "The first test run could not be started."); return; }
  await admin.from("kayla_model_trials").update({ baseline_run_id: runId }).eq("id", next.id);
}

/** Move the comparison in progress forward when its current test run has finished. */
async function settle(admin: any) {
  const { data: t } = await admin.from("kayla_model_trials").select(TRIAL_COLS)
    .in("status", ["baseline", "candidate"]).limit(1).maybeSingle();
  if (!t) { await startNext(admin); return; }

  const runId = t.status === "baseline" ? t.baseline_run_id : t.candidate_run_id;
  const ageMinutes = (Date.now() - Date.parse(t.updated_at)) / 60000;
  if (!runId) {
    if (ageMinutes > 5) { await fail(admin, t.id, "A test run could not be started."); await startNext(admin); }
    return;
  }
  const { data: run } = await admin.from("kayla_benchmark_runs").select("id, finished_at, notes").eq("id", runId).maybeSingle();
  if (!run?.finished_at) {
    if (ageMinutes > RUN_STALL_MINUTES) {
      await fail(admin, t.id, "A test run did not finish. This usually means the AI allowance ran out or the service was busy.");
      await startNext(admin);
    }
    return;
  }

  if (t.status === "baseline") {
    const { data: claimed } = await admin.from("kayla_model_trials").update({ status: "candidate" })
      .eq("id", t.id).eq("status", "baseline").select("id").maybeSingle();
    if (!claimed) return;
    const next = await startRun({
      case_ids: t.case_ids, trial_model: t.candidate_model, trial_seat: t.seat,
      label: `Model check: ${SEAT_LABEL[t.seat as Seat]}, newer model`,
    });
    if (!next) { await fail(admin, t.id, "The second test run could not be started."); await startNext(admin); return; }
    await admin.from("kayla_model_trials").update({ candidate_run_id: next }).eq("id", t.id);
    return;
  }

  const rows = async (id: string) => {
    const { data, error } = await admin.from("kayla_benchmark_results").select("case_id, score, model_used, answer").eq("run_id", id);
    if (error) throw new Error("results unreadable");
    return data ?? [];
  };
  let summary;
  try {
    summary = judgeTrial(await rows(t.baseline_run_id), await rows(t.candidate_run_id), t.current_model, t.candidate_model);
  } catch {
    return; // unreadable now; the next check tries again rather than guessing a verdict
  }
  const list = await catalog();
  const standing = list ? modelStanding(list, t.current_model) : null;
  const retiring = !!standing?.retiring;
  const { data: done } = await admin.from("kayla_model_trials").update({
    status: "finished", verdict: summary.verdict,
    summary: { ...summary, currentRetiring: retiring, currentRetiresOn: standing?.retiresOn ?? null, offer: switchOffered(summary.verdict, retiring) },
  }).eq("id", t.id).eq("status", "candidate").select("id").maybeSingle();
  if (done) await startNext(admin);
}

async function createTrial(admin: any, seat: Seat, current: string, candidate: string, source: "manual" | "quarterly"): Promise<{ ok: true } | { ok: false; error: string }> {
  const [{ data: cases, error: cErr }, { data: recent, error: rErr }] = await Promise.all([
    admin.from("kayla_benchmark_cases").select("id").eq("is_active", true).neq("category", "clinical").limit(400),
    admin.from("kayla_benchmark_results").select("case_id, model_used").order("created_at", { ascending: false }).limit(1000),
  ]);
  if (cErr || rErr) return { ok: false, error: "The test questions could not be read. Please try again." };
  const caseIds = pickTrialCases((cases ?? []).map((c: any) => c.id), recent ?? [], current);
  if (caseIds.length < MIN_PAIRED) {
    return { ok: false, error: "There are not enough recent test answers from the model in use to compare against. Run the full test on the Kayla scoreboard once, then try again." };
  }
  const { error } = await admin.from("kayla_model_trials").insert({ seat, current_model: current, candidate_model: candidate, source, case_ids: caseIds });
  if (error) return { ok: false, error: error.code === "23505" ? "That model has already been tested against the model in use." : "The test could not be saved." };
  return { ok: true };
}

async function overview(admin: any) {
  await settle(admin);
  const [setting, list] = await Promise.all([readSetting(admin), catalog()]);
  const seats: Record<string, unknown> = {};
  for (const seat of SEATS) {
    const model = setting[seat];
    seats[seat] = {
      label: SEAT_LABEL[seat], model, previous: setting.previous[seat] ?? null,
      standing: list ? modelStanding(list, model) : null,
      candidates: list ? pickCandidates(list, model, await triedFor(admin, seat, model)).slice(0, CANDIDATES_SHOWN) : [],
    };
  }
  const { data: trials } = await admin.from("kayla_model_trials")
    .select("id, seat, current_model, candidate_model, source, status, verdict, summary, note, decision, decided_at, created_at")
    .order("created_at", { ascending: false }).limit(30);
  const names = Object.fromEntries((list ?? []).map((m) => [m.id, m.name || m.id]));
  return { catalogRead: !!list, seats, trials: trials ?? [], names };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = await requireAdminOrCron(req, corsHeaders);
  if (!auth.authenticated) return authErrorResponse(auth, corsHeaders);
  const isServer = auth.userId === "service" || auth.userId === "cron";

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!) as any;

  try {
    if (body.action === "overview") return json(await overview(admin));

    if (body.action === "advance") { await settle(admin); return json({ ok: true }); }

    if (body.action === "quarterly") {
      if (!isServer) return json({ error: "This runs on its schedule." }, 403);
      const list = await catalog();
      const setting = await readSetting(admin);
      const notes: string[] = [];
      let queued = 0;
      if (!list) notes.push("The list of available models could not be read, so nothing was tested.");
      else for (const seat of SEATS) {
        const [top] = pickCandidates(list, setting[seat], await triedFor(admin, seat, setting[seat]));
        if (!top) { notes.push(`${SEAT_LABEL[seat]}: no newer model to test.`); continue; }
        const made = await createTrial(admin, seat, setting[seat], top.id, "quarterly");
        if (made.ok) { queued++; notes.push(`${SEAT_LABEL[seat]}: testing ${top.name}.`); }
        else notes.push(`${SEAT_LABEL[seat]}: ${made.error}`);
      }
      await startNext(admin);
      await admin.from("kayla_agent_reports").insert({
        report_type: "model_check", status: list ? "completed" : "failed",
        summary: notes.join(" ").slice(0, 900), issues_found: queued, issues_fixed: 0, issues_requiring_review: 0,
        details: { queued },
      });
      return json({ ok: true, queued, notes });
    }

    if (body.action === "start") {
      if (!isModelId(body.candidate)) return json({ error: "That model name is not recognised." }, 400);
      const list = await catalog();
      if (!list) return json({ error: "The list of available models could not be read. Please try again shortly." }, 503);
      const setting = await readSetting(admin);
      const current = setting[body.seat];
      const allowed = pickCandidates(list, current, await triedFor(admin, body.seat, current)).some((c) => c.id === body.candidate);
      if (!allowed) return json({ error: "That model cannot be tested for this job (already tested, retiring, or outside the price range)." }, 400);
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { count, error: capErr } = await admin.from("kayla_model_trials").select("id", { count: "exact", head: true }).gte("created_at", since);
      if (capErr) return json({ error: "Today's limit could not be checked. Please try again." }, 503);
      if ((count ?? 0) >= TRIALS_PER_DAY) return json({ error: `The limit is ${TRIALS_PER_DAY} model tests a day. Please try again tomorrow.` }, 429);
      const made = await createTrial(admin, body.seat, current, body.candidate, "manual");
      if (!made.ok) return json({ error: made.error }, 409);
      await startNext(admin);
      return json({ ok: true });
    }

    if (body.action === "decide") {
      if (isServer) return json({ error: "Only the owner can decide." }, 403);
      const { data: t } = await admin.from("kayla_model_trials").select(TRIAL_COLS).eq("id", body.trialId).maybeSingle();
      if (!t || t.status !== "finished" || t.decision) return json({ error: "This test is no longer waiting for a decision." }, 409);
      if (body.decision === "decline") {
        await admin.from("kayla_model_trials").update({ decision: "declined", decided_by: auth.userId, decided_at: new Date().toISOString() })
          .eq("id", t.id).is("decision", null);
        return json({ ok: true });
      }
      // Re-check everything at the moment of the switch rather than trusting the saved offer.
      const list = await catalog();
      if (!list) return json({ error: "The list of available models could not be read, so nothing was changed. Please try again shortly." }, 503);
      const candidate = modelStanding(list, t.candidate_model);
      if (!candidate.known || candidate.retiring) return json({ error: "The newer model is no longer offered by its provider, so nothing was changed." }, 409);
      if (!switchOffered(t.verdict, modelStanding(list, t.current_model).retiring)) return json({ error: "This model did not score well enough to switch to." }, 409);
      const setting = await readSetting(admin);
      const seat = t.seat as Seat;
      if (setting[seat] !== t.current_model) return json({ error: "The model in use has changed since this test, so nothing was changed. Run a new test." }, 409);
      const value = {
        quick: setting.quick, deep: setting.deep, [seat]: t.candidate_model,
        previous: { ...setting.previous, [seat]: t.current_model }, changed_at: new Date().toISOString(),
      };
      const { error } = await admin.from("system_settings").upsert({
        setting_key: MODELS_SETTING_KEY, setting_value: value, setting_type: "json", category: "kayla", is_public: false,
        description: "AI models for Kayla's everyday and deeper answers. Changed only by the owner after a scoreboard comparison.",
        updated_by: auth.userId,
      }, { onConflict: "setting_key" });
      if (error) return json({ error: "The change could not be saved, so nothing was changed." }, 500);
      clearModelCache();
      await admin.from("kayla_model_trials").update({ decision: "switched", decided_by: auth.userId, decided_at: new Date().toISOString() }).eq("id", t.id);
      return json({ ok: true });
    }

    if (body.action === "undo") {
      if (isServer) return json({ error: "Only the owner can decide." }, 403);
      const setting = await readSetting(admin);
      const back = setting.previous[body.seat];
      if (!back) return json({ error: "There is no earlier model to go back to." }, 409);
      const list = await catalog();
      if (!list) return json({ error: "The list of available models could not be read, so nothing was changed. Please try again shortly." }, 503);
      if (!modelStanding(list, back).known) return json({ error: "The earlier model has been retired by its provider and can no longer be used." }, 409);
      const now = setting[body.seat];
      const previous = { ...setting.previous }; delete previous[body.seat];
      const { error } = await admin.from("system_settings").upsert({
        setting_key: MODELS_SETTING_KEY,
        setting_value: { quick: setting.quick, deep: setting.deep, [body.seat]: back, previous, changed_at: new Date().toISOString() },
        setting_type: "json", category: "kayla", is_public: false, updated_by: auth.userId,
        description: "AI models for Kayla's everyday and deeper answers. Changed only by the owner after a scoreboard comparison.",
      }, { onConflict: "setting_key" });
      if (error) return json({ error: "The change could not be saved, so nothing was changed." }, 500);
      clearModelCache();
      await admin.from("kayla_model_trials").update({ decision: "undone", decided_by: auth.userId, decided_at: new Date().toISOString() })
        .eq("seat", body.seat).eq("candidate_model", now).eq("decision", "switched");
      return json({ ok: true });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("kayla-model-check failed:", (e as Error).message);
    return json({ error: "Something went wrong. Nothing was changed." }, 500);
  }
});
