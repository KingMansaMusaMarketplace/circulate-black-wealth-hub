import { assertEquals, assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildLibraryBlock, LIBRARY_MAX_CHARS, type LibraryEntry } from "./company-library.ts";

const e = (topic: string, fact: string, audience = "public", status = "approved", category = "company"): LibraryEntry =>
  ({ topic, fact, category, audience, status });

Deno.test("only approved entries are used; drafts and retired entries never reach a prompt", () => {
  const block = buildLibraryBlock([e("Phone", "1-312-900-6004"), e("Draft idea", "not agreed yet", "public", "draft"), e("Old price", "retired fact", "public", "retired")]);
  assert(block.includes("Phone: 1-312-900-6004"));
  assert(!block.includes("not agreed yet"));
  assert(!block.includes("retired fact"));
  assertEquals(buildLibraryBlock([e("Draft idea", "not agreed yet", "public", "draft")]), "");
});

Deno.test("team-only entries are left out unless the reader is an administrator, and are labelled when included", () => {
  const entries = [e("Email", "Partner@1325.AI"), e("List price", "team-only figure", "internal", "approved", "pricing")];
  const visitor = buildLibraryBlock(entries);
  assert(!visitor.includes("team-only figure"));
  const admin = buildLibraryBlock(entries, { includeInternal: true });
  assert(admin.includes("List price: team-only figure [TEAM ONLY"));
  assert(admin.indexOf("Company:") < admin.indexOf("Pricing:"));
});

Deno.test("the library states it cannot override safety, privacy or patent rules, and stays within its size limit", () => {
  const many = Array.from({ length: 80 }, (_, i) => e(`Topic ${i}`, "x".repeat(700)));
  const block = buildLibraryBlock(many);
  assert(block.includes("never overrides safety, privacy or patent rules"));
  assert(block.length < LIBRARY_MAX_CHARS + 1200);
  assert(/more approved entries were left out for length/.test(block));
});
