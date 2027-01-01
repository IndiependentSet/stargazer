import { useState } from 'react';
import { needsDetails, type ReportReason, type ReportWhat } from '../../domain/reports';
import { reportPlayer } from '../../services/repositories/reports';

/** Reporting one player's handle or picture: what, why, and how sending it went. */
export function useReport(playerId: string, first: ReportWhat) {
  const [what, setWhat] = useState<ReportWhat>(first);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [phase, setPhase] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const ready = reason !== null && phase === 'idle' && (!needsDetails(reason) || details.trim() !== '');

  const send = async () => {
    if (!ready || reason === null) return;
    setPhase('sending'); setError('');
    const r = await reportPlayer(playerId, what, reason, details.trim());
    setPhase(r.ok ? 'sent' : 'idle');
    if (!r.ok) setError(/too many/.test(r.error) ? 'You’ve sent a lot of reports today. Try again tomorrow.' : 'Couldn’t send the report. Try again in a moment.');
  };
  return { what, setWhat, reason, setReason, details, setDetails, phase, error, ready, send };
}
