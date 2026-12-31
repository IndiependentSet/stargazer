import { MIN_AGE, PRIVACY_URL, TERMS_URL } from '../../../domain/legal';
import styles from './kit.module.css';

/** Under a sign-in button: the age and terms a player agrees to, and where their data is explained. */
export const LegalNote = () => (
  <p className={styles.legal}>
    By signing in you confirm you’re {MIN_AGE} or older and accept the <a href={TERMS_URL}>Terms</a>. What we do with your data: <a href={PRIVACY_URL}>Privacy</a>.
  </p>
);
