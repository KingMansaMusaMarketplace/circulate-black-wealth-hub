import { createContext, useContext } from 'react';

export type DemoPatient = {
  id: string;
  name: string;
  age: number;
  sex: string;
  mrn: string;
  payer: string;
  conditions: string[];
  allergies: string[];
  risk: 'Low' | 'Moderate' | 'High';
  vitals: { date: string; bp: string; hr: number; a1c?: number; weight: number }[];
  meds: { name: string; dose: string; status: string }[];
  timeline: { date: string; type: string; note: string }[];
};

export type DemoLabRow = { test: string; value: string; range: string; flag: 'H' | 'L' | '' };

/** Fictional case details shown in the preview. They live on the server and arrive only after approval. */
export type DemoCases = {
  inbox: { kind: string; pri: string; patient: string; text: string; due: string }[];
  carePlans: { patient: string; program: string; conditions: string; minutes: number; goal: number; code: string; goals: [string, number][]; next: string }[];
  labPanels: { patient: string; panel: string; date: string; status: string; rows: DemoLabRow[]; kayla: string }[];
  prescriptions: { patient: string; drug: string; dose: string; refills: number; pharmacy: string; status: string }[];
  interactions: { level: string; patient: string; text: string }[];
  audit: { time: string; user: string; action: string; patient: string; detail: string; flag: string }[];
  referrals: { patient: string; to: string; reason: string; step: number; packet: string }[];
  callScript: { who: 'Kayla' | 'Patient' | 'Flag'; text: string }[];
  callTitle: string;
  morningBrief: { lead: string; text: string }[];
  videoVisits: { time: string; patient: string; reason: string; status: string }[];
  cme: { title: string; summary: string; findings: { text: string; page: string }[]; conflicts: string[] };
};

const CASE_KEYS = ['inbox', 'carePlans', 'labPanels', 'prescriptions', 'interactions', 'audit', 'referrals', 'callScript', 'morningBrief', 'videoVisits'] as const;

export function isDemoCases(value: unknown): value is DemoCases {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  const cme = record.cme as Record<string, unknown> | undefined;
  return CASE_KEYS.every(key => Array.isArray(record[key]) && (record[key] as unknown[]).length > 0)
    && typeof record.callTitle === 'string'
    && !!cme && typeof cme.title === 'string' && typeof cme.summary === 'string' && Array.isArray(cme.findings) && Array.isArray(cme.conflicts);
}

export type DemoData = {
  patients: DemoPatient[];
  appointments: { time: string; patient: string; type: string; room: string }[];
  cases: DemoCases;
};

/** Populated only after health-access verifies the current approved viewing or admin session. */
export const DemoDataContext = createContext<DemoData | null>(null);

export function useDemoData(): DemoData {
  const data = useContext(DemoDataContext);
  if (!data) throw new Error('Approved sample data is not loaded');
  return data;
}
