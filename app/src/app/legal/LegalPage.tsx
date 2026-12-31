import { useEffect, useState } from 'react';
import '../../themes/stargazer/tokens.css';
import { GAME_NAME } from '../../domain/brand';
import { LEGAL_DRAFT, LEGAL_UPDATED, PRIVACY_URL, TERMS_URL } from '../../domain/legal';
import { langFrom } from './lang';
import type { Lang, LegalDoc } from './types';
import styles from './Legal.module.css';

const UI = {
  it: { back: `Torna ad ${GAME_NAME}`, updated: 'Ultimo aggiornamento', other: { privacy: 'Termini', terms: 'Privacy' }, draft: 'Bozza: mancano ancora i dati del titolare.' },
  en: { back: `Back to ${GAME_NAME}`, updated: 'Last updated', other: { privacy: 'Terms', terms: 'Privacy' }, draft: 'Draft: the controller’s details are still missing.' },
} as const;

/* The privacy and terms pages: one long text on Stargazer's night, in Italian or English. Pages of their own (not screens
   of the game), so they have an address to link to and open without signing in. */
export function LegalPage({ doc }: { doc: LegalDoc }) {
  const [lang, setLang] = useState<Lang>(() => langFrom(window.location.search, navigator.language));
  const text = doc.text[lang];
  const ui = UI[lang];
  useEffect(() => { document.documentElement.lang = lang; document.title = `${GAME_NAME} · ${text.title}`; }, [lang, text.title]);
  const pick = (next: Lang) => {
    const url = new URL(window.location.href);
    url.searchParams.set('lang', next);
    window.history.replaceState(window.history.state, '', url);
    setLang(next);
  };
  const date = new Date(LEGAL_UPDATED + 'T00:00:00Z').toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <div className={`sg ${styles.page}`}>
      <main className={styles.column}>
        <nav className={styles.nav}>
          <a href="/">‹ {ui.back}</a>
          <span className={styles.langs}>
            {(['it', 'en'] as const).map(l => (
              <button key={l} className={styles.lang} aria-pressed={l === lang} onClick={() => pick(l)}>{l === 'it' ? 'Italiano' : 'English'}</button>
            ))}
          </span>
        </nav>
        {LEGAL_DRAFT && <p className={styles.draft} role="status">{ui.draft}</p>}
        <h1>{text.title}</h1>
        <p className={styles.intro}>{text.intro}</p>
        {text.sections.map(s => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            {s.body.map((b, i) => (typeof b === 'string' ? <p key={i}>{b}</p> : <ul key={i}>{b.map(item => <li key={item}>{item}</li>)}</ul>))}
          </section>
        ))}
        <footer className={styles.footer}>
          <span>{ui.updated}: {date}</span>
          <a href={(doc.id === 'privacy' ? TERMS_URL : PRIVACY_URL) + '?lang=' + lang}>{ui.other[doc.id]}</a>
        </footer>
      </main>
    </div>
  );
}
