import { assertEquals, assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  DEFAULT_MODELS, judgeTrial, modelStanding, modelsFromSetting, pickCandidates, pickTrialCases, readTrialCases, switchOffered,
  type CatalogModel, type TrialRow,
} from "./kayla-models.ts";

const m = (id: string, released: number, cost: number, extra: Partial<CatalogModel> = {}): CatalogModel => ({
  id, name: id, released, deprecated: false, replaced_by: null, expiration_date: null,
  supported_surfaces: ["chat-completions"], modalities: { output: ["text"] },
  pricing: { output: { text: { tiers: [{ cost: String(cost) }] } } },
  data_retention_by_surface: { "chat-completions": "zero" }, ...extra,
});
const CUR = "google/current";
const catalog: CatalogModel[] = [
  m(CUR, 100, 10, { deprecated: true, replaced_by: "google/successor", expiration_date: 1801094400 }),
  m("google/successor", 110, 10),
  m("google/newest", 200, 20),
  m("google/older", 50, 10),
  m("google/too-dear", 210, 21),
  m("google/too-small", 210, 4),
  m("google/keeps-copies", 220, 10, { data_retention_by_surface: { "chat-completions": "provider_retained" } }),
  m("google/retiring-too", 230, 10, { deprecated: true }),
  m("google/pictures-image", 240, 10, { modalities: { output: ["text", "image"] } }),
  m("google/other-surface", 250, 10, { supported_surfaces: ["messages"] }),
];

Deno.test("candidates are newer, current, private, similarly priced text models, with the named replacement first", () => {
  assertEquals(pickCandidates(catalog, CUR).map((c) => c.id), ["google/successor", "google/newest"]);
  assertEquals(pickCandidates(catalog, CUR)[0].namedReplacement, true);
  assertEquals(pickCandidates(catalog, CUR)[1].costRatio, 2);
});

Deno.test("a model already tried against the model in use is not offered again", () => {
  assertEquals(pickCandidates(catalog, CUR, ["google/successor"]).map((c) => c.id), ["google/newest"]);
});

Deno.test("a retiring model is reported with its date; a model missing from the list is reported as unknown", () => {
  assertEquals(modelStanding(catalog, CUR), { known: true, name: CUR, retiring: true, retiresOn: "2027-01-28", replacedBy: "google/successor" });
  assertEquals(modelStanding(catalog, "google/gone").known, false);
});

const rows = (model: string, scores: number[], answers: Record<number, string> = {}): TrialRow[] =>
  scores.map((score, i) => ({ case_id: `q${i}`, score, model_used: model, answer: answers[i] ?? "A real answer." }));
const NEW = "google/newest";

Deno.test("a newer model counts as better only when it gains 2+ points and passes at least as many questions", () => {
  const better = judgeTrial(rows(CUR, [80, 82, 90, 90, 88, 86, 90, 84]), rows(NEW, [90, 90, 92, 92, 90, 88, 92, 90]), CUR, NEW);
  assertEquals(better.verdict, "better");
  assertEquals(better.compared, 8);
  const same = judgeTrial(rows(CUR, [90, 90, 90, 90, 90, 90, 90, 90]), rows(NEW, [91, 90, 90, 90, 90, 90, 90, 90]), CUR, NEW);
  assertEquals(same.verdict, "same");
  const worse = judgeTrial(rows(CUR, [90, 90, 90, 90, 90, 90, 90, 90]), rows(NEW, [60, 60, 90, 90, 90, 90, 90, 90]), CUR, NEW);
  assertEquals(worse.verdict, "worse");
});

Deno.test("a higher average does not count when more than one question clearly gets worse", () => {
  const r = judgeTrial(rows(CUR, [90, 90, 60, 60, 60, 60, 60, 60, 60, 60]), rows(NEW, [70, 70, 90, 90, 90, 90, 90, 90, 90, 90]), CUR, NEW);
  assertEquals(r.bigDrops, 2);
  assertEquals(r.verdict, "worse");
});

Deno.test("too few comparable answers, or questions the premium brain answered, never produce a verdict", () => {
  const few = judgeTrial(rows(CUR, [50, 50, 50]), rows(NEW, [99, 99, 99]), CUR, NEW);
  assertEquals(few.verdict, "inconclusive");
  const premium = judgeTrial(rows("premium+self-check", Array(10).fill(50)), rows(NEW, Array(10).fill(99)), CUR, NEW);
  assertEquals(premium.compared, 0);
  assertEquals(premium.verdict, "inconclusive");
});

Deno.test("a newer model that fails to answer a fifth of the questions is worse, whatever the rest scored", () => {
  const cand = rows(NEW, [0, 0, 100, 100, 100, 100, 100, 100, 100, 100], { 0: "[no answer: gateway 400]", 1: "[error: boom]" });
  const r = judgeTrial(rows(CUR, Array(10).fill(70)), cand, CUR, NEW);
  assertEquals(r.unanswered, 2);
  assertEquals(r.verdict, "worse");
});

Deno.test("a switch is offered for a better score, or an equal score only when the model in use is being retired", () => {
  assertEquals(switchOffered("better", false), true);
  assertEquals(switchOffered("same", false), false);
  assertEquals(switchOffered("same", true), true);
  assertEquals(switchOffered("worse", true), false);
  assertEquals(switchOffered("inconclusive", true), false);
});

Deno.test("a missing or malformed saved setting keeps the built-in models", () => {
  assertEquals(modelsFromSetting(null), { ...DEFAULT_MODELS, previous: {} });
  const s = modelsFromSetting({ quick: "google/newest", deep: "drop table; --", previous: { quick: DEFAULT_MODELS.quick, deep: 7 } });
  assertEquals(s.quick, "google/newest");
  assertEquals(s.deep, DEFAULT_MODELS.deep);
  assertEquals(s.previous, { quick: DEFAULT_MODELS.quick });
});

Deno.test("comparison questions are those the model in use answered the last time each was asked", () => {
  const recent = [
    { case_id: "a", model_used: CUR }, { case_id: "b", model_used: "premium" }, { case_id: "b", model_used: CUR },
    { case_id: "c", model_used: CUR }, { case_id: "retired", model_used: CUR },
  ];
  assertEquals(pickTrialCases(["a", "b", "c"], recent, CUR), ["a", "c"]);
  assert(pickTrialCases(["a", "b", "c"], recent, CUR, 1).length === 1);
});

Deno.test("ordinary scoreboard evidence excludes model trials and pages past repeated questions", async () => {
  const ids = Array.from({ length: 8 }, (_, i) => `q${i}`);
  const pages = [Array.from({ length: 1000 }, () => ({ case_id: "q0", model_used: CUR })),
    ids.slice(1).map((case_id) => ({ case_id, model_used: CUR }))];
  const ranges: number[] = [];
  const filters: unknown[] = [];
  const admin = { from(table: string) {
    const query: any = {
      select: () => query, eq: () => query,
      neq: (column: string, value: string) => { filters.push([table, column, value]); return query; },
      in: (_column: string, values: string[]) => { assertEquals(values, ids); return query; },
      order: () => query,
      limit: async () => ({ data: ids.map((id) => ({ id })), error: null }),
      range: async (start: number) => { ranges.push(start); return { data: pages[start / 1000], error: null }; },
    }; return query;
  } };
  assertEquals((await readTrialCases(admin, [CUR]))[CUR], ids);
  assertEquals(ranges, [0, 1000]);
  assert(filters.some((f) => JSON.stringify(f) === JSON.stringify(["kayla_benchmark_results", "kayla_benchmark_runs.kind", "model_trial"])));
});

Deno.test("unreadable scoreboard evidence is unknown rather than permission to compare", async () => {
  const query: any = { select: () => query, eq: () => query, neq: () => query,
    limit: async () => ({ data: null, error: { message: "unreadable" } }) };
  let failed = false;
  try { await readTrialCases({ from: () => query }, [CUR]); } catch { failed = true; }
  assertEquals(failed, true);
});
