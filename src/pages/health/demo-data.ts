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

export type DemoData = {
  patients: DemoPatient[];
  appointments: { time: string; patient: string; type: string; room: string }[];
};

/** Populated only after health-access verifies the current approved viewing or admin session. */
export const DemoDataContext = createContext<DemoData | null>(null);

export function useDemoData(): DemoData {
  const data = useContext(DemoDataContext);
  if (!data) throw new Error('Approved sample data is not loaded');
  return data;
}
