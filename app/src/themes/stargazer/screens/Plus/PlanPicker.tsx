import { yearlySaving } from '../../../../domain/access';
import type { Plan, PlanId, Plans } from '../../../../services/billing';
import { cx } from '../../kit/cx';
import { PLAN_NAME, perMonth } from './plusCopy';
import styles from './Plus.module.css';

const sub = (plan: Plan) => (plan.id === 'yearly' ? perMonth(plan) : 'Cancel any time');

/** The subscription's plans, one chosen: real radio buttons, so the arrow keys move between them. */
export function PlanPicker({ plans, value, onChange, disabled }: { plans: Plans; value: PlanId; onChange: (id: PlanId) => void; disabled?: boolean }) {
  const { monthly, yearly } = plans;
  const saving = monthly && yearly ? yearlySaving(monthly, yearly) : null;
  return (
    <fieldset className={styles.plans} disabled={disabled}>
      <legend className={styles.srOnly}>Choose a plan</legend>
      {[yearly, monthly].filter(p => p !== undefined).map(p => (
        <label key={p.id} className={cx(styles.plan, p.id === value && styles.planOn)}>
          <input type="radio" name="plan" className={styles.srOnly} checked={p.id === value} onChange={() => onChange(p.id)} />
          <span className={styles.dot} aria-hidden="true" />
          <span className={styles.planText}><b>{PLAN_NAME[p.id]} · {p.price}</b><span>{sub(p)}</span></span>
          {p.id === 'yearly' && saving !== null && <span className={styles.save}>Save {saving}%</span>}
        </label>
      ))}
    </fieldset>
  );
}
