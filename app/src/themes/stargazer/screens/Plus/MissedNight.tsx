import { Button } from '../../kit/Button';
import { CloseIcon } from '../../kit/icons';
import styles from './Plus.module.css';

/** Under a finished night: the way to the nights gone by. Closing it puts it away for the night. */
export const MissedNight = ({ onOpen, onClose }: { onOpen: () => void; onClose: () => void }) => (
  <aside className={styles.missed} aria-label="Past nights">
    <div className={styles.missedText}><b>Missed a night?</b><span>Past nights are in the archive.</span></div>
    <Button kind="soft" size="sm" onClick={onOpen}>See them</Button>
    <button className={styles.missedClose} aria-label="Close" onClick={onClose}><CloseIcon /></button>
  </aside>
);
