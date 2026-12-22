import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { allowedOrigin, contactByEmailPath, contactSummary, returnOrigin } from "./hubspot-paths.ts";

Deno.test("a contact is looked up by plain email address only, asking for three fields", () => {
  assertEquals(contactByEmailPath(" Dr.Lee@Clinic.org "),
    "/crm/objects/2026-09/contacts/dr.lee%40clinic.org?idProperty=email&properties=lifecyclestage,hs_lead_status,notes_last_contacted");
  assertEquals(contactByEmailPath("a@b.com/../../owners"), null);
  assertEquals(contactByEmailPath("a@b.com?x=1"), null);
  assertEquals(contactByEmailPath(""), null);
  assertEquals(contactByEmailPath(null), null);
});

Deno.test("only the stage, lead status and last-contact date leave the server", () => {
  const s = contactSummary({ id: "9", properties: { email: "x@y.com", phone: "555", lifecyclestage: "lead", hs_lead_status: "", notes_last_contacted: "2026-11-30T15:00:00Z", amount: "9000" } });
  assertEquals(s, { found: true, stage: "lead", leadStatus: null, lastContacted: "2026-11-30" });
  assertEquals(contactSummary({}), { found: true, stage: null, leadStatus: null, lastContacted: null });
});

Deno.test("only the company's own sites may start a HubSpot sign-in", () => {
  assertEquals(allowedOrigin("https://1325.ai"), "https://1325.ai");
  assertEquals(allowedOrigin("https://circulate-black-wealth-hub.lovable.app"), "https://circulate-black-wealth-hub.lovable.app");
  assertEquals(allowedOrigin("https://1325.ai.evil.com"), null);
  assertEquals(allowedOrigin("https://evil.com/?x=1325.ai"), null);
  assertEquals(allowedOrigin("http://1325.ai"), null);
  assertEquals(allowedOrigin(null), null);
});

Deno.test("HubSpot sign-in returns only to this app's own addresses", () => {
  assertEquals(returnOrigin("https://1325.ai"), "https://1325.ai");
  assertEquals(returnOrigin("https://circulate-black-wealth-hub.lovable.app"), "https://circulate-black-wealth-hub.lovable.app");
  assertEquals(returnOrigin("https://someone-else.lovable.app"), null);
  assertEquals(returnOrigin("https://other.lovableproject.com"), null);
  assertEquals(returnOrigin("http://localhost"), null);
  assertEquals(returnOrigin("https://1325.ai/path"), null);
});
