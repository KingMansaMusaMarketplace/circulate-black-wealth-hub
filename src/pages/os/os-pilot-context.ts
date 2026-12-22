import { createContext, useContext } from 'react';
import type { OsPilot } from './os-stations';

/** Filled only with scenarios the server sent after confirming access. */
export const OsPilotContext = createContext<OsPilot | null>(null);

export function useOsPilot(): OsPilot {
  const pilot = useContext(OsPilotContext);
  if (!pilot) throw new Error('Walkthrough scenarios are not loaded');
  return pilot;
}
