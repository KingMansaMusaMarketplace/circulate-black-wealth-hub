import { assert, assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { INVITATION_SUBJECT, invitationHtml, invitationSignupUrl } from "./content.ts";

Deno.test("invitation email carries only fixed wording and the signup link", () => {
  const url = invitationSignupUrl("https://1325.ai", "abc-123");
  assertEquals(url, "https://1325.ai/business-signup?invite=abc-123");
  const html = invitationHtml(url);
  assertEquals(INVITATION_SUBJECT, "You're Invited to Join 1325.AI");
  // The builder takes no member-written text, so two members always send identical wording.
  assertEquals(invitationHtml.length, 1);
  assertEquals(html.split(url).length, 2);
  assert(!html.includes("Personal message"));
  const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assertEquals(links, [url]);
});

Deno.test("a crafted token cannot add a second address to the link", () => {
  const url = invitationSignupUrl(undefined, 'x"><a href="https://evil.example">');
  assert(!url.includes('"') && !url.includes("<"));
  assert(url.startsWith("https://1325.ai/business-signup?invite="));
});
