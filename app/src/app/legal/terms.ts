import { GAME_NAME } from '../../domain/brand';
import { CONTROLLER, MIN_AGE, SITE_HOST } from '../../domain/legal';
import type { LegalDoc } from './types';

/* The terms of use, in both languages: also where players learn how to report a handle or picture (DSA art. 11, 12, 14, 16). */
export const TERMS: LegalDoc = {
  id: 'terms',
  text: {
    it: {
      title: 'Termini',
      intro: `Le regole per usare ${GAME_NAME} (${SITE_HOST}). Usando il gioco le accetti.`,
      sections: [
        { heading: 'Chi offre il gioco', body: [`${GAME_NAME} è offerto da ${CONTROLLER.name}. Contatto: ${CONTROLLER.email}.`] },
        { heading: 'Il servizio', body: ['Il gioco è gratuito: non ci sono acquisti né pubblicità. Puoi giocare senza account; l’account serve a salvare i progressi, giocare con gli amici e comparire nelle classifiche.'] },
        { heading: 'Il tuo account', body: [`Devi avere almeno ${MIN_AGE} anni. Custodisci l’accesso alla tua email, perché i link di accesso arrivano lì. Puoi eliminare l’account quando vuoi da Me › Edit › Privacy and data.`] },
        { heading: 'Nickname, immagini e nomi', body: [
          'Sei responsabile di ciò che scegli. Non sono ammessi:',
          ['contenuti illegali, offensivi, discriminatori o sessuali;', 'foto o nomi di altre persone senza il loro permesso, o che fingono di essere loro;', 'contenuti che violano diritti altrui;', 'trucchi, programmi automatici o tentativi di alterare punteggi e classifiche o di disturbare il servizio.'],
          'I contenuti restano tuoi. Ci permetti di conservarli e mostrarli nel gioco finché li tieni.',
        ] },
        { heading: 'Segnalare un contenuto', body: [
          `Se hai un account, tocca la bandierina accanto al nickname di un giocatore. Altrimenti scrivi a ${CONTROLLER.email} indicando il nickname, dove l’hai visto, perché lo ritieni illegale o contrario a queste regole, e il tuo nome ed email. Ti confermiamo la ricezione, lo esamina una persona e ti comunichiamo la decisione: nel gioco, sotto Me, oppure per email.`,
          'Possiamo rimuovere un contenuto o, nei casi gravi o ripetuti, sospendere o chiudere un account. Lo comunichiamo alla persona interessata spiegando il motivo; può scrivere allo stesso indirizzo per chiedere di riesaminare la decisione, e resta libera di rivolgersi al giudice.',
          'Lo stesso indirizzo è il punto di contatto per utenti e autorità ai sensi del regolamento (UE) 2022/2065, in italiano o inglese.',
        ] },
        { heading: 'Proprietà del gioco', body: ['Codice, grafica, testi e livelli del gioco sono protetti. Puoi usarli per giocare e condividere i tuoi risultati, non per copiarli o rivenderli.'] },
        { heading: 'Disponibilità e responsabilità', body: ['Cerchiamo di tenere il gioco sempre attivo, ma può cambiare, fermarsi o contenere errori. Nei limiti consentiti dalla legge non rispondiamo dei danni che non dipendono da noi. Restano sempre validi i diritti che la legge riconosce ai consumatori e la responsabilità per dolo o colpa grave.'] },
        { heading: 'Legge applicabile', body: ['Si applica la legge italiana. Se sei un consumatore mantieni le tutele del Paese in cui vivi e puoi rivolgerti al giudice del luogo in cui risiedi.'] },
        { heading: 'Modifiche', body: ['Se cambiamo questi termini aggiorniamo la data in fondo e, se il cambiamento è importante, ti avvisiamo prima. Se non sei d’accordo puoi eliminare l’account.'] },
      ],
    },
    en: {
      title: 'Terms',
      intro: `The rules for using ${GAME_NAME} (${SITE_HOST}). By using the game you accept them.`,
      sections: [
        { heading: 'Who offers the game', body: [`${GAME_NAME} is offered by ${CONTROLLER.name}. Contact: ${CONTROLLER.email}.`] },
        { heading: 'The service', body: ['The game is free: no purchases and no ads. You can play without an account; an account saves your progress, lets you play with friends and puts you on the leaderboards.'] },
        { heading: 'Your account', body: [`You must be at least ${MIN_AGE}. Look after your email account, because the sign-in links go there. You can delete your account whenever you like in Me › Edit › Privacy and data.`] },
        { heading: 'Handles, pictures and names', body: [
          'You answer for what you choose. Not allowed:',
          ['anything illegal, abusive, discriminatory or sexual;', 'photos or names of other people without their permission, or pretending to be them;', 'anything that infringes someone else’s rights;', 'cheating, bots, or trying to tamper with scores and leaderboards or disrupt the service.'],
          'Your content stays yours. You let us store it and show it in the game for as long as you keep it there.',
        ] },
        { heading: 'Reporting content', body: [
          `If you have an account, tap the flag beside a player’s handle. Otherwise write to ${CONTROLLER.email} with the handle, where you saw it, why you think it is illegal or against these rules, and your name and email. We confirm we got it, a person looks at it, and we tell you what was decided: in the game, under Me, or by email.`,
          'We may remove content or, in serious or repeated cases, suspend or close an account. We tell the person concerned and explain why; they can write to the same address to have the decision reviewed, and remain free to go to court.',
          'The same address is the point of contact for users and authorities under Regulation (EU) 2022/2065, in Italian or English.',
        ] },
        { heading: 'Who owns the game', body: ['The game’s code, artwork, texts and levels are protected. You may use them to play and to share your results, not to copy or resell them.'] },
        { heading: 'Availability and liability', body: ['We try to keep the game running, but it may change, stop or contain mistakes. As far as the law allows, we aren’t liable for damage we didn’t cause. The rights the law gives consumers, and liability for wilful misconduct or gross negligence, always stand.'] },
        { heading: 'Law', body: ['Italian law applies. If you are a consumer you keep the protection of the country you live in, and you can go to the courts there.'] },
        { heading: 'Changes', body: ['If we change these terms we update the date below and, if the change matters, tell you beforehand. If you disagree you can delete your account.'] },
      ],
    },
  },
};
