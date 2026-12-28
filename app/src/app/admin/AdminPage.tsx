import type { ReactNode } from 'react';
import '../../themes/stargazer/tokens.css';
import { Starfield } from '../../themes/stargazer/kit/Starfield';
import { AuthProvider } from '../../services/auth/AuthProvider';
import { AdminGate } from './AdminGate';
import { AdminNav, type AdminPage as Page } from './AdminNav';
import styles from './Admin.module.css';

/** The frame every admin entry renders: Stargazer's night behind it, sign-in state, the admin gate, the nav.
    `open` drops the sign-in, the gate and the nav (the other pages stay admin-only), for a page that needs
    neither, like the playground when PLAYGROUND_OPEN is set. */
export function AdminPage({ current, open = false, children }: { current: Page; open?: boolean; children: ReactNode }) {
  return (
    <div className={`sg ${styles.frame}`}>
      <Starfield wide />
      <div className={styles.content}>
        {open ? <>
          <p className={styles.openNote} role="note">Open playground: anyone with the link can try it. Nothing is saved.</p>
          {children}
        </> : (
          <AuthProvider>
            <AdminGate>
              <AdminNav current={current} />
              {children}
            </AdminGate>
          </AuthProvider>
        )}
      </div>
    </div>
  );
}
