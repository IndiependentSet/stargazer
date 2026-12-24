import type { ReactNode } from 'react';
import { Button, Message } from '../../../ui';
import styles from './Notice.module.css';

/** A page that has one thing to say (nothing published yet, a locked level) and the way back. */
export function Notice({ children, onBack }: { children: ReactNode; onBack: () => void }) {
  return (
    <div className={styles.page}>
      <Message tone="muted">{children}</Message>
      <Button variant="glass" onClick={onBack}>BACK TO DASHBOARD</Button>
    </div>
  );
}
