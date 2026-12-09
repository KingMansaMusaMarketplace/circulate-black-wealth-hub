// Second-pass reviewer for anything Kayla's team prepares for the owner.
// Checks the owner's standing rules, corrects what has one right answer,
// and flags the rest as "Needs your eyes". Pure rules: no AI call, no sending.

export type ReviewKind = "client" | "clinic" | "internal";
export interface ReviewIssue { rule: string; message: string; fixed: boolean }
export interface ReviewResult {
  status: "checked" | "needs_eyes";
  text: string;
  issues: ReviewIssue[];
  rulesRun: number;
}

const ALLOWED_EMAILS = new Set(["partner@1325.ai", "thomas@1325.ai", "noreply@1325.ai"]);
const HQ_PHONE = "3129006004";
const PATENT_LONG = "U.S. Provisional Patent Application No. 63/969,202 — 46 claims pending";
const PATENT_SHORT = "USPTO Provisional 63/969,202";

type Rule = (text: string, kind: ReviewKind, issues: ReviewIssue[]) => string;

const RULES: Rule[] = [
  // Only Partner@1325.AI and Thomas@1325.ai exist.
  (text, _k, issues) => text.replace(/\b[A-Za-z0-9._%+-]+@1325\.ai\b/gi, (m) => {
    if (ALLOWED_EMAILS.has(m.toLowerCase())) return m;
    issues.push({ rule: "company-email", fixed: true, message: `“${m}” is not a real company address; changed to Partner@1325.AI.` });
    return "Partner@1325.AI";
  }),
  // Always "Agentic AI Employees".
  (text, _k, issues) => text.replace(/(Agentic\s+)?AI\s+(Employees|employees|agents|Agents)\b/g, (m, agentic) => {
    if (agentic && /Employees$/.test(m)) return m;
    issues.push({ rule: "agentic", fixed: true, message: `“${m}” changed to “Agentic AI Employees”.` });
    return "Agentic AI Employees";
  }),
  // The team is always 42.
  (text, _k, issues) => {
    const wrong = [...text.matchAll(/\b(\d+)\s+Agentic AI Employees\b/g)].filter((m) => m[1] !== "42");
    if (wrong.length) issues.push({ rule: "team-count", fixed: false, message: `Says “${wrong[0][0]}”; the team is always 42 Agentic AI Employees.` });
    return text;
  },
  // Never "FTEs Replaced".
  (text, _k, issues) => text.replace(/FTEs?\s+Replaced/gi, (m) => {
    issues.push({ rule: "roles-covered", fixed: true, message: `“${m}” changed to “~4 Roles Covered”.` });
    return "~4 Roles Covered";
  }),
  // 1325.AI leads; the parent brand never stands alone.
  (text, _k, issues) => {
    if (/Mansa Musa Marketplace/i.test(text) && !/1325\.AI/i.test(text)) {
      issues.push({ rule: "brand-name", fixed: false, message: "Mentions Mansa Musa Marketplace without 1325.AI; 1325.AI must lead." });
    }
    return text;
  },
  // Patent wording.
  (text, kind, issues) => {
    if (/patent pending|USPTO Patent\b/i.test(text)) {
      issues.push({ rule: "patent-wording", fixed: false, message: `Uses patent wording that overstates the filing. Use “${PATENT_LONG}”.` });
    } else if (/63\/969,?202/.test(text)) {
      if (kind !== "internal") {
        issues.push({ rule: "patent-number", fixed: false, message: "Quotes the patent application number to a client; say “patent-protected” instead." });
      } else if (!text.includes(PATENT_LONG) && !text.includes(PATENT_SHORT)) {
        issues.push({ rule: "patent-wording", fixed: false, message: `Patent reference is not in the approved wording: “${PATENT_LONG}”.` });
      }
    }
    return text;
  },
  // The only company phone is 1-312-900-6004.
  (text, _k, issues) => {
    const phones = text.match(/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g) ?? [];
    for (const p of phones) {
      const digits = p.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
      if (digits !== HQ_PHONE) issues.push({ rule: "company-phone", fixed: false, message: `Phone number “${p.trim()}” is not the company number, 1-312-900-6004.` });
    }
    return text;
  },
  // Headquarters address.
  (text, _k, issues) => {
    if (/111th/i.test(text) && !/1000 E\. 111th St(reet|\.)?,? Suite 1100/i.test(text)) {
      issues.push({ rule: "company-address", fixed: false, message: "Address does not match 1000 E. 111th St., Suite 1100, Chicago, Illinois 60628." });
    }
    return text;
  },
  // Clients are never quoted prices, percentages or promises in a draft.
  (text, kind, issues) => {
    if (kind === "internal") return text;
    if (/\$\s?\d|\b\d+(\.\d+)?\s?%/.test(text)) issues.push({ rule: "no-prices", fixed: false, message: "Mentions a price or percentage. Confirm it is one you want to quote." });
    if (/\bguarantee[sd]?\b|\bwe promise\b|\bI promise\b/i.test(text)) issues.push({ rule: "no-guarantees", fixed: false, message: "Makes a guarantee or promise." });
    if (/HIPAA[- ]compliant|FDA[- ](approved|cleared)|\bcertified\b/i.test(text)) issues.push({ rule: "no-compliance-claims", fixed: false, message: "Claims a certification or compliance status that has not been confirmed." });
    if (/\bAtwater\b/i.test(text)) issues.push({ rule: "named-person", fixed: false, message: "Names a person who should not be named in outgoing paperwork." });
    return text;
  },
  // Clinic drafts must say where the product stands.
  (text, kind, issues) => {
    if (kind === "clinic" && !/private preview/i.test(text)) {
      issues.push({ rule: "clinical-status", fixed: false, message: "Does not say 1325 Clinical is in private preview with sample data only." });
    }
    return text;
  },
  // Blanks left for the owner.
  (text, _k, issues) => {
    if (/\[Thomas:/i.test(text)) issues.push({ rule: "blank-to-fill", fixed: false, message: "Has a blank marked [Thomas: …] for you to fill in before sending." });
    return text;
  },
];

export function reviewText(input: string, kind: ReviewKind): ReviewResult {
  const issues: ReviewIssue[] = [];
  let text = input;
  for (const rule of RULES) text = rule(text, kind, issues);
  const open = issues.some((i) => !i.fixed);
  return { status: open ? "needs_eyes" : "checked", text, issues, rulesRun: RULES.length };
}

/** Rule-breaking findings worth one rewrite; a blank for the owner is not a writing fault. */
export function rewriteReasons(r: ReviewResult): string[] {
  return r.issues.filter((i) => !i.fixed && i.rule !== "blank-to-fill").map((i) => i.message);
}

interface BriefingLike {
  happened: { label: string; value: number }[];
  attention: { key: string; priority: number }[];
  topThree: { key: string }[];
}

/** Do the briefing's numbers and ordering hold together? */
export function reviewBriefingNumbers(b: BriefingLike): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  if (b.happened.some((h) => !Number.isInteger(h.value) || h.value < 0)) {
    issues.push({ rule: "numbers", fixed: false, message: "A count in “What happened” is not a whole, non-negative number." });
  }
  const sorted = b.attention.every((a, i) => i === 0 || b.attention[i - 1].priority >= a.priority);
  if (!sorted) issues.push({ rule: "order", fixed: false, message: "Waiting items are not in priority order." });
  const expected = b.attention.slice(0, 3).map((a) => a.key).join(",");
  if (b.topThree.map((a) => a.key).join(",") !== expected) {
    issues.push({ rule: "top-three", fixed: false, message: "The top three do not match the three highest-priority waiting items." });
  }
  return issues;
}
