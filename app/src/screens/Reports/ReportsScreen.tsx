import { useState } from 'react';
import { groupReports, reasonLabel, settledReports } from '../../domain/reports';
import { useResource } from '../../hooks/useResource';
import { decideReport, listReports } from '../../services/repositories/reports';
import { Button } from '../../themes/stargazer/kit/Button';
import { Note } from '../../themes/stargazer/kit/Page';
import { ReportCard } from './ReportCard';
import styles from './Reports.module.css';

const OUTCOME = { removed: 'Removed', kept: 'Left as it is', gone: 'Already changed', open: '' } as const;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');

/** Admin-only: the handles and pictures players have reported, each with every report of it, to remove or leave; and what was decided lately. */
export function ReportsScreen() {
  const reports = useResource('reports', listReports);
  const [write, setWrite] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const decide = async (id: number, remove: boolean, note: string) => {
    setWrite({ busy: true, error: null });
    const r = await decideReport(id, remove, note);
    setWrite({ busy: false, error: r.ok ? null : r.error });
    reports.reload();
  };
  const open = groupReports(reports.data ?? []);
  const settled = settledReports(reports.data ?? []);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1>Reports</h1>
        <p>Players are told what you decide, and why. They never learn who reported them.</p>
        <Button size="xs" kind="soft" onClick={reports.reload}>Refresh</Button>
      </header>
      {write.error && <Note tone="error">{write.error}</Note>}
      {reports.error ? <Note tone="error">{reports.error}</Note>
        : reports.loading ? <Note>Loading…</Note>
        : open.length === 0 ? <Note>Nothing to look at.</Note>
        : open.map(g => <ReportCard key={g[0].id} group={g} busy={write.busy} onDecide={(remove, note) => void decide(g[0].id, remove, note)} />)}
      {settled.length > 0 && (
        <section className={styles.card} aria-label="Decided in the last 30 days">
          <h2>Decided in the last 30 days</h2>
          <ul className={styles.settled}>
            {settled.map(r => <li key={r.id}><b>@{r.handle}</b> {r.what} · {reasonLabel(r.reason)} · {OUTCOME[r.status]} · {day(r.decided_at)}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
