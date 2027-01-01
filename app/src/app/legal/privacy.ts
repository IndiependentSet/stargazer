import { GAME_NAME } from '../../domain/brand';
import { CONTROLLER, MIN_AGE, SITE_HOST } from '../../domain/legal';
import type { LegalDoc } from './types';

/* The privacy notice (GDPR art. 13), in both languages. It describes what the code does: when what the game collects, shows
   or sends elsewhere changes, change both texts (and LEGAL_UPDATED) with it. */
export const PRIVACY: LegalDoc = {
  id: 'privacy',
  text: {
    it: {
      title: 'Privacy',
      intro: `Quali dati raccoglie ${GAME_NAME} (${SITE_HOST}), perché, e cosa puoi fare. In breve: puoi giocare senza account, non c’è pubblicità, non ti tracciamo e non vendiamo dati.`,
      sections: [
        { heading: 'Chi risponde dei tuoi dati', body: [`Il titolare del trattamento è ${CONTROLLER.name}. Per qualsiasi richiesta scrivi a ${CONTROLLER.email}.`] },
        { heading: 'Quali dati usiamo e perché', body: [
          [
            'Se accedi con l’email: il tuo indirizzo, per mandarti il link di accesso e riconoscere il tuo account.',
            'Se accedi con Google: email, nome e immagine del profilo che Google ci comunica. Nome e immagine restano nel sistema di accesso e il gioco non li mostra.',
            'Profilo: il nickname (all’inizio è casuale) e l’immagine, se ne scegli una.',
            'Gioco: risultati, serie di notti, viaggio, Meteor Rush, duelli e punteggio, nomi dati alle costellazioni, amici e squadre.',
            'Segnalazioni: se segnali un nickname o una foto, cosa hai segnalato e perché. La persona segnalata non sa chi è stato.',
            'Dati tecnici: indirizzo IP, tipo di browser, pagine richieste e orari, che i server ricevono a ogni visita e usano per far funzionare e proteggere il sito.',
          ],
          'Base giuridica: per account e gioco, l’esecuzione del servizio che ci chiedi (art. 6.1.b GDPR); per sicurezza, prevenzione degli abusi e classifiche, il nostro legittimo interesse a offrire un gioco sicuro e corretto (art. 6.1.f); per le segnalazioni, i nostri obblighi di legge (art. 6.1.c). Dare l’email è facoltativo: serve solo se vuoi un account.',
          'Non usiamo la tua email per pubblicità o newsletter e non prendiamo decisioni automatizzate che abbiano effetti su di te.',
        ] },
        { heading: 'Cosa vedono gli altri', body: ['Nickname, immagine, codice amico, punteggi e serie sono pubblici, anche per chi non ha un account. L’email non è mai visibile agli altri. Se non vuoi farti riconoscere, scegli un nickname di fantasia e non usare una tua foto.'] },
        { heading: 'Chi tratta i dati per noi', body: [
          [
            'Vercel (Stati Uniti): ospita il sito e riceve i dati tecnici delle visite.',
            'Supabase: conserva account e dati di gioco in un database a Londra, nel Regno Unito.',
            'Resend (Stati Uniti): invia le email di accesso e ne conserva i registri.',
            'Google: solo se scegli “Continue with Google”, secondo la sua informativa.',
          ],
          'Il Regno Unito è coperto da una decisione di adeguatezza della Commissione europea. I trasferimenti verso gli Stati Uniti si basano sul Data Privacy Framework UE-USA o sulle clausole contrattuali standard. Puoi chiederci una copia delle garanzie.',
        ] },
        { heading: 'Per quanto tempo', body: ['Teniamo i dati dell’account e di gioco finché hai un account: quando lo elimini vengono cancellati subito, e spariscono dalle eventuali copie di sicurezza con la loro normale rotazione. I duelli già giocati restano nello storico dell’avversario senza alcun riferimento a te. Le segnalazioni si cancellano un anno dopo la decisione, o prima se chi le ha fatte o ricevute elimina l’account. I registri tecnici e quelli delle email restano per il tempo limitato previsto da ciascun fornitore.'] },
        { heading: 'Cookie e memoria del dispositivo', body: [
          'Non usiamo cookie di profilazione né statistiche. Sul tuo dispositivo salviamo solo ciò che serve al funzionamento, quindi non ti chiediamo un consenso:',
          [
            'la sessione di accesso, finché non esci;',
            'i cieli di stasera completati senza account, per non perderli se poi accedi;',
            'il fatto che hai già visto l’introduzione, finché non chiudi la scheda;',
            'una copia dei file del gioco, per aprirlo anche senza connessione.',
          ],
          'Puoi cancellare tutto dalle impostazioni del browser.',
        ] },
        { heading: 'I tuoi diritti', body: [
          'Puoi chiedere di accedere ai tuoi dati, correggerli, cancellarli, limitarne l’uso, riceverne una copia e opporti ai trattamenti basati sul legittimo interesse. Molto puoi farlo da solo in Me › Edit › Privacy and data: scaricare i tuoi dati o eliminare l’account.',
          `Per il resto scrivi a ${CONTROLLER.email}: rispondiamo entro un mese. Puoi anche presentare reclamo al Garante per la protezione dei dati personali (garanteprivacy.it).`,
        ] },
        { heading: 'Età minima', body: [`Per creare un account devi avere almeno ${MIN_AGE} anni. Se pensi che una persona più giovane ne abbia creato uno, scrivici e lo elimineremo.`] },
        { heading: 'Modifiche', body: ['Se questa informativa cambia, aggiorniamo la data in fondo. Se il cambiamento è importante, ti avvisiamo nel gioco o per email.'] },
      ],
    },
    en: {
      title: 'Privacy',
      intro: `What ${GAME_NAME} (${SITE_HOST}) collects, why, and what you can do about it. In short: you can play without an account, there are no ads, we don’t track you and we don’t sell data.`,
      sections: [
        { heading: 'Who answers for your data', body: [`The data controller is ${CONTROLLER.name}. For any request, write to ${CONTROLLER.email}.`] },
        { heading: 'What we use and why', body: [
          [
            'If you sign in by email: your address, to send you the sign-in link and recognise your account.',
            'If you sign in with Google: the email, name and profile picture Google gives us. The name and picture stay in the sign-in system and the game doesn’t show them.',
            'Profile: your handle (random at first) and your picture, if you choose one.',
            'Play: results, streak, voyage, Meteor Rush, duels and rating, the names you give constellations, friends and squads.',
            'Reports: if you report a handle or picture, what you reported and why. The person reported isn’t told who did it.',
            'Technical data: IP address, browser type, pages requested and times, which the servers receive on every visit and use to run and protect the site.',
          ],
          'Legal basis: for the account and the game, providing the service you ask for (GDPR art. 6.1.b); for security, preventing abuse and leaderboards, our legitimate interest in running a safe and fair game (art. 6.1.f); for reports, our legal obligations (art. 6.1.c). Giving your email is optional: it’s only needed if you want an account.',
          'We don’t use your email for advertising or newsletters, and we make no automated decisions that affect you.',
        ] },
        { heading: 'What others see', body: ['Your handle, picture, friend code, scores and streak are public, even to people without an account. Your email is never shown to anyone else. If you’d rather not be recognised, pick a made-up handle and don’t use a photo of yourself.'] },
        { heading: 'Who handles data for us', body: [
          [
            'Vercel (United States): hosts the site and receives the technical data of each visit.',
            'Supabase: keeps accounts and game data in a database in London, United Kingdom.',
            'Resend (United States): sends the sign-in emails and keeps their logs.',
            'Google: only if you choose “Continue with Google”, under its own privacy policy.',
          ],
          'The United Kingdom is covered by an adequacy decision of the European Commission. Transfers to the United States rely on the EU-US Data Privacy Framework or on standard contractual clauses. You can ask us for a copy of the safeguards.',
        ] },
        { heading: 'For how long', body: ['We keep account and game data for as long as you have an account: when you delete it they are erased at once, and leave any backups as those are routinely replaced. Duels already played stay in your opponent’s history with nothing pointing to you. Reports are deleted a year after the decision, or sooner if either player deletes their account. Technical and email logs are kept for the limited time each provider sets.'] },
        { heading: 'Cookies and device storage', body: [
          'We use no profiling cookies and no analytics. We only store on your device what the game needs to work, so we don’t ask for consent:',
          [
            'your sign-in session, until you sign out;',
            'tonight’s skies charted without an account, so they aren’t lost if you then sign in;',
            'that you’ve already seen the introduction, until you close the tab;',
            'a copy of the game’s files, so it opens without a connection.',
          ],
          'You can clear all of it from your browser’s settings.',
        ] },
        { heading: 'Your rights', body: [
          'You can ask to see your data, correct it, delete it, limit its use, receive a copy, and object to uses based on legitimate interest. Much of it you can do yourself in Me › Edit › Privacy and data: download your data or delete your account.',
          `For anything else write to ${CONTROLLER.email}: we answer within a month. You can also complain to the Italian data protection authority, the Garante (garanteprivacy.it), or to the one where you live.`,
        ] },
        { heading: 'Minimum age', body: [`You must be at least ${MIN_AGE} to create an account. If you think someone younger has made one, write to us and we’ll delete it.`] },
        { heading: 'Changes', body: ['If this notice changes, we update the date below. If the change matters, we tell you in the game or by email.'] },
      ],
    },
  },
};
