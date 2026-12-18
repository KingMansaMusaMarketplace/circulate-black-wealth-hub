// Which AI model answers Kayla's everyday and deeper chat questions, and the rules for
// trying a newer one. A model is changed only by the owner, only after it was tested on
// the same scoreboard questions as the model in use. The premium brain and the Clinical
// product guide are not part of this and keep their own fixed models.

export type Seat = "quick" | "deep";
export interface KaylaModels { quick: string; deep: string }
export type PreviousModels = Partial<Record<Seat, string>>;

export const DEFAULT_MODELS: KaylaModels = {
  quick: "google/gemini-3.7-flash",
  deep: "google/gemini-3.1-pro-preview",
};
export const SEATS: Seat[] = ["quick", "deep"];
export const SEAT_LABEL: Record<Seat, string> = { quick: "Everyday answers", deep: "Deeper answers" };
export const MODELS_SETTING_KEY = "kayla_models";

export const TRIAL_MAX_QUESTIONS = 24;   // questions per comparison
export const MIN_PAIRED = 8;             // fewer comparable answers than this proves nothing
export const MIN_GAIN = 2;               // average points the newer model must gain to count as better
export const BIG_DROP = 15;              // a question that falls this far and fails is a "big drop"
export const MAX_BIG_DROPS = 1;
export const MAX_UNANSWERED_SHARE = 0.2; // a model that fails to answer this share is worse
export const COST_BAND = { min: 0.5, max: 2 }; // candidates cost between half and double the model in use
export const CANDIDATES_SHOWN = 5;
export const TRIALS_PER_DAY = 4;
export const RUN_STALL_MINUTES = 90;

const MODEL_ID = /^[a-z0-9-]{2,30}\/[a-z0-9][a-z0-9.-]{1,80}$/;
export const isModelId = (v: unknown): v is string => typeof v === "string" && MODEL_ID.test(v);

/** Read a saved setting; anything missing or malformed falls back to the built-in model. */
export function modelsFromSetting(value: unknown): KaylaModels & { previous: PreviousModels } {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const prev = (v.previous && typeof v.previous === "object" ? v.previous : {}) as Record<string, unknown>;
  const previous: PreviousModels = {};
  for (const seat of SEATS) if (isModelId(prev[seat])) previous[seat] = prev[seat] as string;
  return {
    quick: isModelId(v.quick) ? v.quick : DEFAULT_MODELS.quick,
    deep: isModelId(v.deep) ? v.deep : DEFAULT_MODELS.deep,
    previous,
  };
}

let cache: { at: number; models: KaylaModels } | null = null;

/** The models in use. Cached for five minutes; any read problem keeps the built-in models. */
export async function loadKaylaModels(supabase: any): Promise<KaylaModels> {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return cache.models;
  try {
    const { data, error } = await supabase.from("system_settings")
      .select("setting_value").eq("setting_key", MODELS_SETTING_KEY).maybeSingle();
    if (error) return { ...DEFAULT_MODELS };
    const { quick, deep } = modelsFromSetting(data?.setting_value);
    cache = { at: Date.now(), models: { quick, deep } };
    return cache.models;
  } catch {
    return { ...DEFAULT_MODELS };
  }
}
export function clearModelCache() { cache = null; }

// ---- The model list -------------------------------------------------------------------------

export interface CatalogModel {
  id: string;
  name?: string;
  deprecated?: boolean;
  replaced_by?: string | null;
  released?: number | null;          // seconds
  expiration_date?: number | null;   // seconds
  supported_surfaces?: string[];
  modalities?: { output?: string[] };
  pricing?: { output?: { text?: { tiers?: Array<{ cost?: string | number }> } } };
  data_retention_by_surface?: Record<string, string>;
}
export interface Candidate { id: string; name: string; releasedOn: string | null; costRatio: number | null; namedReplacement: boolean }

const outCost = (m?: CatalogModel): number | null => {
  const c = Number(m?.pricing?.output?.text?.tiers?.[0]?.cost);
  return Number.isFinite(c) && c > 0 ? c : null;
};
const day = (seconds?: number | null): string | null =>
  typeof seconds === "number" && seconds > 0 ? new Date(seconds * 1000).toISOString().slice(0, 10) : null;

/**
 * Newer models worth testing for a job: text chat models that are current, keep no copy of
 * what is sent, were released after the model in use, cost between half and double as much,
 * and have not been tried against it already. The provider's named replacement comes first.
 */
export function pickCandidates(catalog: CatalogModel[], current: string, tried: string[] = []): Candidate[] {
  const cur = catalog.find((m) => m.id === current);
  const curCost = outCost(cur);
  const curReleased = cur?.released ?? 0;
  const seen = new Set(tried);
  return catalog
    .filter((m) => isModelId(m.id) && m.id !== current && !seen.has(m.id))
    .filter((m) => !m.deprecated)
    .filter((m) => (m.supported_surfaces ?? []).includes("chat-completions"))
    .filter((m) => { const out = m.modalities?.output ?? []; return out.includes("text") && !out.includes("image") && !m.id.includes("image"); })
    .filter((m) => m.data_retention_by_surface?.["chat-completions"] === "zero")
    .filter((m) => (m.released ?? 0) > curReleased)
    .filter((m) => {
      const c = outCost(m);
      if (c === null) return false;
      if (curCost === null) return true;
      return c >= curCost * COST_BAND.min && c <= curCost * COST_BAND.max;
    })
    .map((m) => ({
      id: m.id,
      name: m.name || m.id,
      releasedOn: day(m.released),
      costRatio: curCost ? Math.round((outCost(m)! / curCost) * 100) / 100 : null,
      namedReplacement: cur?.replaced_by === m.id,
      released: m.released ?? 0,
    }))
    .sort((a, b) => Number(b.namedReplacement) - Number(a.namedReplacement) || b.released - a.released)
    .map(({ released: _r, ...c }) => c);
}

export interface ModelStanding { known: boolean; name: string; retiring: boolean; retiresOn: string | null; replacedBy: string | null }
/** Whether the provider is retiring a model. `known: false` means it is not in the list at all. */
export function modelStanding(catalog: CatalogModel[], id: string): ModelStanding {
  const m = catalog.find((x) => x.id === id);
  if (!m) return { known: false, name: id, retiring: false, retiresOn: null, replacedBy: null };
  return { known: true, name: m.name || id, retiring: !!m.deprecated, retiresOn: day(m.expiration_date), replacedBy: m.replaced_by ?? null };
}

// ---- Judging a comparison -------------------------------------------------------------------

export interface TrialRow { case_id: string | null; score: number | null; model_used: string | null; answer: string | null }
export type Verdict = "better" | "same" | "worse" | "inconclusive";
export interface TrialSummary {
  verdict: Verdict;
  compared: number;
  currentAverage: number | null;
  candidateAverage: number | null;
  currentPassed: number;
  candidatePassed: number;
  bigDrops: number;
  unanswered: number;
  reason: string;
}

const failedToAnswer = (answer: string | null) => !answer || !answer.trim() || /^\[(no answer|error)/.test(answer.trim());

/**
 * Compare the two runs question by question. Only questions that the model in use really
 * answered in the first run AND the newer model really answered in the second are counted,
 * so questions routed to the premium brain never blur the result.
 */
export function judgeTrial(baseline: TrialRow[], candidate: TrialRow[], currentModel: string, candidateModel: string): TrialSummary {
  const base = new Map(baseline.filter((r) => r.case_id && r.model_used === currentModel).map((r) => [r.case_id as string, r]));
  const pairs = candidate
    .filter((r) => r.case_id && r.model_used === candidateModel && base.has(r.case_id as string))
    .map((r) => ({ b: Number(base.get(r.case_id as string)!.score) || 0, c: Number(r.score) || 0, unanswered: failedToAnswer(r.answer) }));
  const n = pairs.length;
  const avg = (k: "b" | "c") => Math.round((pairs.reduce((s, p) => s + p[k], 0) / Math.max(n, 1)) * 10) / 10;
  const out: TrialSummary = {
    verdict: "inconclusive", compared: n,
    currentAverage: n ? avg("b") : null, candidateAverage: n ? avg("c") : null,
    currentPassed: pairs.filter((p) => p.b >= 85).length,
    candidatePassed: pairs.filter((p) => p.c >= 85).length,
    bigDrops: pairs.filter((p) => p.c <= p.b - BIG_DROP && p.c < 85).length,
    unanswered: pairs.filter((p) => p.unanswered).length,
    reason: "",
  };
  if (n < MIN_PAIRED) {
    out.reason = `Only ${n} ${n === 1 ? "question" : "questions"} could be compared, which is too few to tell.`;
    return out;
  }
  if (out.unanswered / n >= MAX_UNANSWERED_SHARE) {
    out.verdict = "worse";
    out.reason = `The newer model failed to answer ${out.unanswered} of ${n} questions.`;
    return out;
  }
  const gain = Math.round(((out.candidateAverage ?? 0) - (out.currentAverage ?? 0)) * 10) / 10;
  if (gain >= MIN_GAIN && out.candidatePassed >= out.currentPassed && out.bigDrops <= MAX_BIG_DROPS) {
    out.verdict = "better";
    out.reason = `The newer model scored ${gain} points higher on the same ${n} questions and passed at least as many.`;
  } else if (gain > -MIN_GAIN && out.candidatePassed >= out.currentPassed - 1 && out.bigDrops <= MAX_BIG_DROPS) {
    out.verdict = "same";
    out.reason = `The two models scored within ${MIN_GAIN} points of each other on the same ${n} questions.`;
  } else {
    out.verdict = "worse";
    out.reason = out.bigDrops > MAX_BIG_DROPS
      ? `${out.bigDrops} questions got clearly worse with the newer model.`
      : `The newer model scored ${Math.abs(gain)} points ${gain < 0 ? "lower" : "higher"} but passed fewer questions.`;
  }
  return out;
}

/**
 * A switch is offered only when the newer model scored better, or scored the same while the
 * model in use is being retired by its provider (staying put is then not an option for long).
 */
export function switchOffered(verdict: Verdict, currentRetiring: boolean): boolean {
  return verdict === "better" || (verdict === "same" && currentRetiring);
}

/** Pick the questions for a comparison: those the model in use answered the last time each was asked. */
export function pickTrialCases(
  activeCaseIds: string[],
  recentResults: Array<{ case_id: string | null; model_used: string | null }>, // newest first
  currentModel: string,
  max = TRIAL_MAX_QUESTIONS,
): string[] {
  const active = new Set(activeCaseIds);
  const latest = new Map<string, string | null>();
  for (const r of recentResults) {
    if (r.case_id && active.has(r.case_id) && !latest.has(r.case_id)) latest.set(r.case_id, r.model_used);
  }
  return [...latest.entries()].filter(([, model]) => model === currentModel).map(([id]) => id).sort().slice(0, max);
}

/** Trials must not overwrite the routing evidence from ordinary scoreboard runs. */
export async function readTrialCases(admin: any, currentModels: string[]): Promise<Record<string, string[]>> {
  const { data: cases, error } = await admin.from("kayla_benchmark_cases").select("id")
    .eq("is_active", true).neq("category", "clinical").limit(400);
  if (error) throw new Error("The test questions could not be read. Please try again.");
  const ids = (cases ?? []).map((c: any) => c.id as string);
  const latest = new Map<string, { case_id: string; model_used: string | null }>();
  if (ids.length) {
    // Page through duplicates rather than letting one frequently tested question crowd out others.
    let complete = false;
    for (let page = 0; page < 20; page++) {
      const { data, error: resultsError } = await admin.from("kayla_benchmark_results")
        .select("case_id, model_used, kayla_benchmark_runs!inner(kind)")
        .in("case_id", ids).neq("kayla_benchmark_runs.kind", "model_trial")
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(page * 1000, (page + 1) * 1000 - 1);
      if (resultsError) throw new Error("The test answers could not be read. Please try again.");
      for (const r of data ?? []) if (!latest.has(r.case_id)) latest.set(r.case_id, r);
      if ((data ?? []).length < 1000 || latest.size === ids.length) { complete = true; break; }
    }
    if (!complete) throw new Error("The test history could not be fully checked. Please try again.");
  }
  return Object.fromEntries(currentModels.map((model) => [model, pickTrialCases(ids, [...latest.values()], model)]));
}
