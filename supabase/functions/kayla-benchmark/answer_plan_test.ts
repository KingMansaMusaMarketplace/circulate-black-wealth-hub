import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { chatAnswerPlan } from "./answer-plan.ts";
import { DEFAULT_MODELS } from "../_shared/kayla-models.ts";

Deno.test("grant and tax questions use the premium brain like live chat", () => {
  assertEquals(chatAnswerPlan("complex", "Is a grant that charges a $99 application fee legit?").premium, true);
  assertEquals(chatAnswerPlan("complex", "Can I take the home office tax deduction?").premium, true);
});

Deno.test("critical questions always search the web and use the premium brain", () => {
  const plan = chatAnswerPlan("critical", "What licenses do I need for a food truck?");
  assertEquals(plan.forceWeb, true);
  assertEquals(plan.premium, true);
});

Deno.test("simple questions stay on the fast model without forced web search", () => {
  const plan = chatAnswerPlan("simple", "Hi Kayla");
  assertEquals(plan, { model: DEFAULT_MODELS.quick, forceWeb: false, premium: false });
});

Deno.test("a model under test replaces only its own job", () => {
  const models = { quick: "vendor/new-quick", deep: DEFAULT_MODELS.deep };
  assertEquals(chatAnswerPlan("simple", "Hi Kayla", models).model, "vendor/new-quick");
  assertEquals(chatAnswerPlan("complex", "Compare two loyalty ideas for my shop", models).model, DEFAULT_MODELS.deep);
});
