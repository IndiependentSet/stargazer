import { displayName } from '../../../domain/profile';
import { FlagIcon } from './icons';
import { useReportPlayer, type Reportable } from './ReportContext';
import styles from './kit.module.css';

/** The small flag beside another player: opens the report sheet about them. Nothing when nobody is signed in. */
export function ReportButton({ player }: { player: Reportable }) {
  const report = useReportPlayer();
  if (!report) return null;
  const label = `Report ${displayName(player) || 'this player'}`;
  return <button className={styles.flag} aria-label={label} title={label} onClick={() => report(player)}><FlagIcon /></button>;
}
