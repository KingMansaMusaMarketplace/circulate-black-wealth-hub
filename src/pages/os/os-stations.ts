// Public outline of the 1325 OS walkthrough. The detailed sample materials are held on the server
// (supabase/functions/os-access/stations.ts) and only sent after access is confirmed there.
export interface OsTool { name: string; items: string[]; sample: string }
export interface OsStation { id: string; title: string; summary: string; tools: OsTool[] }
export interface OsContent { business: string; stations: OsStation[] }

export const OS_OUTLINE: { id: string; title: string; summary: string; toolCount: number }[] = [
  { id: 'command', title: 'AI Command & Kayla Autopilot', summary: 'Kayla works around the clock, briefs you every morning and reacts to every event.', toolCount: 4 },
  { id: 'marketing', title: 'Marketing & Revenue Studio', summary: 'Reviews, reputation, search visibility, social posts and email campaigns in one place.', toolCount: 6 },
  { id: 'commerce', title: 'Storefront & Commerce', summary: 'Take payments, reward loyal customers, book appointments and manage stock and prices.', toolCount: 5 },
  { id: 'finance', title: 'CFO & Financial Suite', summary: 'Accounting, cash forecasts, grants, lending, investor and tax readiness.', toolCount: 6 },
  { id: 'operations', title: 'Operations & Legal Vault', summary: 'Documents, contracts, licenses and suppliers — nothing slips through the cracks.', toolCount: 4 },
  { id: 'community', title: 'Community Wealth & Impact', summary: 'Show customers and partners the good your business does.', toolCount: 3 },
];

export const OS_TOOL_COUNT = 28;
