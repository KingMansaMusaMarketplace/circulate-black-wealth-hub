import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { reviewText, reviewBriefingNumbers, rewriteReasons } from "./kayla-reviewer.ts";

Deno.test("addresses that do not exist are changed to Partner@1325.AI; the two real ones are kept", () => {
  const r = reviewText("Write to contact@1325.ai, business@1325.AI or support@1325.ai. Or Partner@1325.AI / Thomas@1325.ai.", "internal");
  assert(!/contact@|business@|support@/i.test(r.text));
  assert(r.text.includes("Thomas@1325.ai"));
  assertEquals(r.issues.filter((i) => i.rule === "company-email").length, 3);
  assertEquals(r.status, "checked");
});

Deno.test("the team is always 42 Agentic AI Employees", () => {
  assertEquals(reviewText("our 42 AI employees", "internal").text, "our 42 Agentic AI Employees");
  assertEquals(reviewText("our 42 Agentic AI Employees", "internal").issues.length, 0);
  assertEquals(reviewText("our 33 Agentic AI Employees", "internal").status, "needs_eyes");
});

Deno.test("FTEs Replaced becomes ~4 Roles Covered", () => {
  assertEquals(reviewText("FTEs Replaced: 4", "internal").text, "~4 Roles Covered: 4");
});

Deno.test("patent wording must be the approved form, and clients never get the number", () => {
  assertEquals(reviewText("Patent Pending 63/969,202", "internal").status, "needs_eyes");
  assertEquals(reviewText("U.S. Provisional Patent Application No. 63/969,202 — 46 claims pending", "internal").status, "checked");
  assertEquals(reviewText("USPTO Provisional 63/969,202", "internal").status, "checked");
  assertEquals(reviewText("Covered by USPTO Provisional 63/969,202. 1325.AI", "client").status, "needs_eyes");
});

Deno.test("only the company phone and headquarters address pass", () => {
  assertEquals(reviewText("Call 1-312-900-6004 or (312) 900-6004 or 312.900.6004", "client").status, "checked");
  assertEquals(reviewText("Call 312-555-0199", "client").status, "needs_eyes");
  assertEquals(reviewText("1000 E. 111th St., Suite 1100, Chicago, Illinois 60628", "client").status, "checked");
  assertEquals(reviewText("100 E. 111th Street, Chicago", "client").status, "needs_eyes");
});

Deno.test("client drafts with prices, promises, compliance claims or a protected name need the owner's eyes", () => {
  for (const t of ["It is $149 a month", "you keep 5% of revenue", "We guarantee results", "It is HIPAA compliant", "Dr. Atwater will call you"]) {
    assertEquals(reviewText(`${t}. 1325.AI`, "client").status, "needs_eyes", t);
  }
  assertEquals(reviewText("Revenue grew 5%", "internal").status, "checked");
});

Deno.test("clinic drafts must state private preview; a blank for the owner is flagged but not a rewrite reason", () => {
  assertEquals(reviewText("Welcome to the Founding Clinic list.", "clinic").status, "needs_eyes");
  const r = reviewText("1325 Clinical is in private preview with sample data only. [Thomas: confirm the date]", "clinic");
  assertEquals(r.status, "needs_eyes");
  assertEquals(rewriteReasons(r).length, 0);
});

Deno.test("briefing numbers and top three must hold together", () => {
  const good = { happened: [{ label: "a", value: 2 }], attention: [{ key: "x", priority: 9 }, { key: "y", priority: 5 }], topThree: [{ key: "x" }, { key: "y" }] };
  assertEquals(reviewBriefingNumbers(good).length, 0);
  assertEquals(reviewBriefingNumbers({ ...good, topThree: [{ key: "y" }] }).length, 1);
  assertEquals(reviewBriefingNumbers({ ...good, happened: [{ label: "a", value: -1 }] }).length, 1);
});
