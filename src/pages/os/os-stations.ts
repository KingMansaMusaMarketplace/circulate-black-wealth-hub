// Public outline of the 1325 OS walkthrough. The detailed sample materials are held on the server
// (supabase/functions/os-access/stations.ts) and only sent after access is confirmed there.
export interface OsTool { name: string; items: string[]; sample: string }
export interface OsStation { id: string; title: string; summary: string; tools: OsTool[] }
/** Rehearsal scenarios. Held on the server and sent only after access is confirmed there. */
export interface OsPilot {
  dispatch: { agent: string; dept: string; action: string; needsOk?: boolean }[];
  reviews: { stars: number; text: string; reply: { warm: string; formal: string } }[];
  posts: Record<string, string>;
  menu: { name: string; price: number }[];
  taxRate: number;
  pointsPerDollar: number;
  startingCash: number;
  monthlyCosts: number;
  docs: { name: string; days: number }[];
  localShare: number;
}
export interface OsContent { business: string; stations: OsStation[]; pilot: OsPilot }

const list = (v: unknown) => Array.isArray(v) && v.length > 0;
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
export function isOsPilot(v: unknown): v is OsPilot {
  const p = v as OsPilot | null;
  return !!p && typeof p === 'object' && list(p.dispatch) && list(p.reviews) && list(p.menu) && list(p.docs)
    && !!p.posts && Object.keys(p.posts).length > 0
    && num(p.taxRate) && num(p.pointsPerDollar) && num(p.startingCash) && num(p.monthlyCosts) && num(p.localShare);
}

export const OS_OUTLINE: { id: string; title: string; summary: string; toolCount: number }[] = [
  { id: 'command', title: 'AI Command & Kayla Autopilot', summary: 'Kayla works around the clock, briefs you every morning and reacts to every event.', toolCount: 4 },
  { id: 'marketing', title: 'Marketing & Revenue Studio', summary: 'Reviews, reputation, search visibility, social posts and email campaigns in one place.', toolCount: 6 },
  { id: 'commerce', title: 'Storefront & Commerce', summary: 'Take payments, reward loyal customers, book appointments and manage stock and prices.', toolCount: 5 },
  { id: 'finance', title: 'CFO & Financial Suite', summary: 'Accounting, cash forecasts, grants, lending, investor and tax readiness.', toolCount: 6 },
  { id: 'operations', title: 'Operations & Legal Vault', summary: 'Documents, contracts, licenses and suppliers — nothing slips through the cracks.', toolCount: 4 },
  { id: 'community', title: 'Community Wealth & Impact', summary: 'Show customers and partners the good your business does.', toolCount: 3 },
];

export const OS_TOOL_COUNT = 28;
