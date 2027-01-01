import { useState, type ReactNode } from 'react';
import { ReportContext, type Reportable } from '../../kit/ReportContext';
import { ReportSheet } from './ReportSheet';

/** Lets any page under it report a player (`ReportButton`), with the sheet drawn over whatever page is open. */
export function ReportProvider({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const [about, setAbout] = useState<Reportable | null>(null);
  return (
    <ReportContext.Provider value={signedIn ? setAbout : null}>
      {children}
      {about && signedIn && <ReportSheet player={about} onClose={() => setAbout(null)} />}
    </ReportContext.Provider>
  );
}
