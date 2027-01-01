import { createContext, useContext } from 'react';

/** Who a report is about, as the page it starts from knows them. */
export interface Reportable { id: string; username?: string | null; avatar?: string | null }

/** Opens the report sheet; null when nobody is signed in (reports then go by email, as the Terms say). */
export const ReportContext = createContext<((player: Reportable) => void) | null>(null);
export const useReportPlayer = () => useContext(ReportContext);
