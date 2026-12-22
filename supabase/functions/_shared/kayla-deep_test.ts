import { assertEquals, assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { premiumChatAnswer, runDeepJsonReport, PREMIUM_MODEL, STANDARD_DEEP_MODEL } from "./kayla-deep.ts";

const schema = { type: "object", properties: { total: { type: "number" } }, required: ["total"], additionalProperties: false };
async function withResponses(texts: string[], work: (calls: Record<string, unknown>[]) => Promise<void>) {
  const original = globalThis.fetch;
  const originalKey = Deno.env.get("LOVABLE_API_KEY");
  Deno.env.set("LOVABLE_API_KEY", "test-only-placeholder");
  const calls: Record<string, unknown>[] = [];
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    calls.push(body);
    if (body.model === STANDARD_DEEP_MODEL) return Response.json({ choices: [{ message: { tool_calls: [{ function: { arguments: '{"total":12}' } }] } }] });
    const text = texts.shift() ?? "";
    return new Response(`data: ${JSON.stringify({type: "response.output_text.delta", delta: text})}\n\ndata: ${JSON.stringify({type:"response.completed", response:{status:"completed"}})}\n\ndata: [DONE]\n\n`, {headers:{"Content-Type":"text/event-stream"}});
  };
  try { await work(calls); } finally {
    globalThis.fetch = original;
    if (originalKey === undefined) Deno.env.delete("LOVABLE_API_KEY"); else Deno.env.set("LOVABLE_API_KEY", originalKey);
  }
}
Deno.test("premium reports use GPT-6.3 Astra and preserve strict output", async () => {
  await withResponses(['{"total":12}'], async calls => {
    const result = await runDeepJsonReport({ prompt:"Calculate 5 + 7", schema, schemaName:"total", lovableApiKey:"test-only-placeholder" });
    assertEquals(result, {result:{total:12},modelUsed:"premium"});
    assertEquals(calls[0].model, "openai/gpt-6.3-astra");
    assertEquals(calls[0].text, {format:{type:"json_schema",name:"total",strict:true,schema}});
    assert(!("max_output_tokens" in calls[0]));
  });
});
Deno.test("premium chat drafts and self-check both use the upgraded model", async () => {
  await withResponses(["Draft: the total is twelve dollars.", "The total is twelve dollars. Check your figures."], async calls => {
    const result = await premiumChatAnswer({systemPrompt:"Use only supplied figures", messages:[{role:"user",content:"Add 5 and 7 dollars"}],lovableApiKey:"test-only-placeholder"});
    assertEquals(result?.reviewed,true);
    assertEquals(calls.map(c=>c.model),[PREMIUM_MODEL,PREMIUM_MODEL]);
    assertEquals(result?.text,"The total is twelve dollars. Check your figures.");
  });
});
Deno.test("unusable premium report keeps the standard fallback", async () => {
  await withResponses(["not json"], async calls => {
    const result = await runDeepJsonReport({prompt:"Calculate 5 + 7",schema,schemaName:"total",lovableApiKey:"test-only-placeholder"});
    assertEquals(result,{result:{total:12},modelUsed:"standard"});
    assertEquals(calls[1].model,STANDARD_DEEP_MODEL);
  });
});
