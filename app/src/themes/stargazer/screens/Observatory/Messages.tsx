import { CONTROLLER } from '../../../../domain/legal';
import { messageText } from '../../../../domain/reports';
import { useMarkRead, type Messages as MessagesState } from '../../../../game/account/useMessages';
import { Scroll } from '../../kit/Layout';
import { Note } from '../../kit/Page';
import styles from './Observatory.module.css';

/* Me sub-page "Messages": what was decided about the player's own handle or picture, and about the reports they made. */
export function Messages({ state }: { state: MessagesState }) {
  useMarkRead(state);
  return (
    <Scroll label="Messages">
      {state.error ? <Note tone="error">Couldn’t read your messages.</Note>
        : state.loading ? <Note>Reading your messages…</Note>
        : state.messages.length === 0 ? <Note>Nothing here. If you report a player, the answer arrives on this page.</Note>
        : state.messages.map(m => {
          const text = messageText(m);
          return (
            <section key={(m.mine ? 'm' : 'r') + m.id} className={styles.card}>
              <b>{text.title}</b>
              <p className={styles.copy}>{text.body}</p>
              {m.note && <p className={styles.copy}>“{m.note}”</p>}
              <p className={styles.copy}>{new Date(m.decided_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
            </section>
          );
        })}
      {state.messages.length > 0 && <p className={styles.copy}>Think a decision is wrong? Write to {CONTROLLER.email} and a person will look again.</p>}
    </Scroll>
  );
}
