# Piano: pagamenti in Stargazer con RevenueCat

Stato: **costruito e spento, da provare con un account RevenueCat vero** (2026-12-24, basata su `main` a `fd0e57e`). Niente di questo è ancora nel gioco.
Percorsi relativi ad `app/` salvo dove indicato. Le schermate di riferimento sono nella demo "Demo acquisti Stargazer".

## 1. Obiettivo

Una serie di pull request, una sopra l'altra, che porta i pagamenti nel gioco **spenti**. Finché l'interruttore è spento, per i giocatori non
cambia niente: si può pubblicare il gioco gratis subito e accendere i pagamenti più avanti, senza un altro rilascio.

Il lavoro è finito quando sono veri tutti i criteri della sezione 8. Il merge e l'accensione restano al proprietario:
il merge applica da solo le migrazioni al database di produzione.

## 2. Regole del prodotto

| Modo | Gratis | A pagamento |
|---|---|---|
| Tonight | Tutta la notte in corso, streak, classifiche, atlante, telescopio | Notti passate (archivio): Stargazer+ |
| Voyage | Livelli 1–10 (Luna) | Livelli 11–100: acquisto unico **oppure** Stargazer+ |
| Meteor Rush | 3 partite al giorno che contano, uguali per tutti | Allenamento illimitato, fuori classifica: Stargazer+ |
| Star Duel | Tutto, senza limiti | Niente |

Prezzi: €2,99 al mese, €19,99 all'anno, prova di 7 giorni; Voyage da solo €4,99. I prezzi si impostano in RevenueCat e
l'app li legge da lì: nel codice non c'è nessun prezzo, e anche lo sconto dell'annuale si calcola (oggi è il 44%).

Regole fisse:
- Non si vendono mai punti, Elo, tempo, aiuti o partite Rush che contano.
- L'archivio non tocca streak, lune, classifiche e statistiche.
- Disdire non cancella niente. L'accesso resta fino alla fine del periodo pagato; dopo, i progressi restano salvati
  ma i livelli 11–100 si richiudono, a meno di avere comprato il Voyage.
- Chi ha superato il livello 10 **al momento dell'accensione** tiene il Voyage per sempre.
- Durante una partita non compare mai un'offerta.

Fuori da questo lavoro: temi, telescopi, nuove icone, costellazioni della domenica, statistiche avanzate, limite ai duelli,
app per gli store.

## 3. Perché RevenueCat, e cosa non risolve

- Gratis sotto $2.500 di incassi al mese; da lì in su 1% su tutto l'incasso del mese. A parte c'è la commissione di
  Stripe sulle carte, che è il gateway usato sotto.
- I webhook sono nel piano Pro, che è appunto quello gratuito sotto la soglia.
- Lo stesso abbonamento varrà su App Store e Google Play quando ci saranno le app.
- **Non è il venditore ufficiale.** Con RevenueCat Web Billing il venditore sei tu, quindi IVA, rimborsi e obblighi
  fiscali sono tuoi. Stripe Tax calcola l'IVA, ma le registrazioni e i versamenti restano a te. Esiste un'alternativa,
  Stripe Managed Payments collegato a RevenueCat, in cui il venditore è Stripe: vedi D1.

## 4. Cosa c'è oggi su main che va sistemato

1. **Le notti passate sono pubbliche**: `daily_levels` è leggibile da chiunque per ogni giorno già iniziato (quelli futuri no).
2. **Anche i livelli 11–100 sono pubblici**: `pool_levels` è leggibile da chiunque, e `pool_pick` si può chiamare
   direttamente su qualunque pool. Bloccare solo `campaign_level` non basterebbe.
3. **Trappola**: `survival_level` legge `pool_levels` con i permessi di chi la chiama. Chiudere la tabella senza renderla
   `security definer` rompe Meteor Rush.
4. **I risultati del Voyage li scrive l'app** (`campaign_clears`). Non possono quindi dire chi è "già oltre il 10":
   chiunque potrebbe scriversi un risultato finto. Serve una fotografia unica, fatta all'accensione.
5. **Anche `site_clears` accetta qualunque giorno**: con l'archivio aperto si potrebbero riempire notti vecchie e salire
   nella classifica di sempre.
6. **Meteor Rush da non registrati non ha limiti**: basterebbe uscire dall'account per allenarsi gratis (vedi D2).

Limite da accettare: il generatore dei livelli gira anche nel browser e il seme dipende dal giorno. Una persona esperta
potrebbe rigenerarsi un cielo. Il blocco vale per i giocatori normali, non è una protezione assoluta.

## 5. Come funziona

```
app ──(SDK RevenueCat)──► pagamento ──► RevenueCat ──(webhook)──► funzione revenuecat-webhook ─┐
app ──(dopo l'acquisto, o "Restore")──► funzione billing-sync ──────────────────────────────────┤
                                                                                                ▼
        entrambe chiedono a RevenueCat lo stato attuale del giocatore e lo scrivono in `entitlements`
                                                                                                ▼
                         campaign_level, archive_week, start_survival_run controllano `entitlements`
```

- **Identità**: l'ID cliente in RevenueCat è l'`id` Supabase del giocatore. Per comprare bisogna aver fatto l'accesso;
  niente acquisti anonimi.
- **Il server decide, l'app mostra.** L'app non sblocca mai niente da sola in base a quello che dice l'SDK.
- **Il webhook è solo un campanello.** Dopo ogni avviso la funzione rilegge lo stato da RevenueCat e lo riscrive per
  intero. Così avvisi doppi, in ritardo o fuori ordine non fanno danni.
- **`billing-sync`** fa lo stesso su richiesta del giocatore, per sbloccare subito dopo il pagamento e recuperare un
  avviso perso (RevenueCat riprova 5 volte, poi smette).
- **Scadenza**: ogni diritto ha `expires_at`; superata quella data non vale più, anche se l'avviso non è mai arrivato.

### Database (nuove migrazioni, mai modifiche a quelle esistenti)

| File | Contenuto |
|---|---|
| `…-billing-entitlements.sql` | `billing_settings` (una riga: `enabled`, `voyage_free_until` = 10, `rush_daily_runs` = 3), `entitlements` (`user_id`, `key` = `plus` o `voyage`, `source`, `expires_at`, `environment`), `billing_events` (ID evento unico). Funzioni `payments_on()`, `has_access(uid, key)`, `my_access()` per l'app, `apply_entitlements(…)` solo per `service_role`, `enable_payments()` solo per admin: scatta la fotografia dei giocatori oltre il 10 e accende, in un'unica transazione |
| `…-close-level-reads.sql` | Toglie la lettura diretta di `pool_levels` e di `pool_pick`; `survival_level` diventa `security definer`. Vale anche a pagamenti spenti, perché l'app non legge mai quella tabella |
| `…-paid-voyage.sql` | `campaign_level` oltre il 10 richiede `voyage` o `plus`; un trigger rifiuta risultati oltre il 10 senza diritto |
| `…-archive.sql` | `daily_levels` leggibile solo per oggi e ieri; `archive_days()` (quali notti esistono, per tutti) e `archive_week(day)` (solo `plus`); tabella `archive_clears`, separata; `site_clears` rifiuta i giorni prima di ieri |
| `…-rush-daily-limit.sql` | `start_survival_run` conta le partite iniziate oggi (UTC), con un lock per giocatore; `rush_runs_today()` |

Tutti i blocchi, tranne `close-level-reads`, valgono solo se `payments_on()`. Un rifiuto usa un codice d'errore suo
(`PT402`), così l'app distingue "serve comprare" da un errore vero. Le righe con `environment = 'SANDBOX'` valgono solo
per gli admin: in produzione una carta di prova non sblocca niente a nessun altro.

### Funzioni server (`supabase/functions/`)

- `revenuecat-webhook`: `verify_jwt = false`; controlla la firma HMAC sul corpo grezzo e l'header `Authorization`,
  scarta gli eventi già visti, rilegge lo stato e lo applica. In caso di errore risponde 5xx, così RevenueCat riprova.
- `billing-sync`: richiede il login; il giocatore può sincronizzare solo se stesso, con un limite di frequenza.
- `_shared/billing.ts`: la parte pura (stato RevenueCat → diritti, verifica firma), coperta da Vitest.
- `.github/workflows/deploy-functions.yml`: le pubblica al merge su `main`.

### App

| Livello | Cosa |
|---|---|
| `domain/access.ts` | Regole pure: cosa è aperto, bloccato o in offerta, dato l'accesso del giocatore |
| `services/repositories/access.ts`, `archive.ts` | Lettura da Supabase, con `Result<T>`. Tabella o funzione mancante = pagamenti spenti |
| `services/billing/` | L'SDK `@revenuecat/purchases-js`, caricato **solo** quando si apre un'offerta: pesa circa 330 KB compresso |
| `game/hooks/useAccess.ts` | Accesso del giocatore, tenuto in `useAppState`, riletto dopo un acquisto |
| `themes/stargazer/screens/Plus/` | Pannello Stargazer+, acquisto del Voyage, conferma, gestione dell'abbonamento |
| Schermate esistenti | Night charted (riquadro che si chiude), Me (mesi passati e lucchetti), Voyage ("Venus is waiting" dopo il volo), Rush (contatore e allenamento), Edit profile (abbonamento e "Restore purchases") |

CATASTROPHE INC. non vende niente: davanti a un livello bloccato mostra una riga di testo che rimanda a Stargazer.

## 6. Fasi

PR in bozza, ognuna basata sulla precedente, da unire in quest'ordine:

| PR | Branch | Contenuto |
|---|---|---|
| 1 | `claude/wizardly-carson-9ds25i` → `main` | Questo piano, gli agenti e il database (fase 1) |
| 2 | `claude/payments-2-functions` → PR 1 | Funzioni server (fase 2) |
| 3 | `claude/payments-3-access` → PR 2 | Regole e servizi dell'app (fase 3) |
| 4 | `claude/payments-4-screens` → PR 3 | Schermate, prove e documentazione (fasi 4–6) |

Ognuna si può unire da sola senza cambiare niente per i giocatori. Non si passa alla fase dopo se `npm run check` e i controlli SQL non sono verdi.

| Fase | Lavoro | Dipende da |
|---|---|---|
| 1 | Migrazioni, con un controllo in `sql/ci/checks/` per ognuna | – |
| 2 | Funzioni server e loro test, con RevenueCat simulato | 1 |
| 3 | `domain/access`, repository, `useAccess`, servizio di acquisto dietro un'interfaccia sostituibile nei test | 1 |
| 4 | Schermate, copiando la demo | 3 |
| 5 | Prova completa in un browser con acquisti simulati; poi con la sandbox vera, se ci sono le chiavi | 2, 4 |
| 6 | Revisione finale, correzioni, CLAUDE.md e `sql/README.md` aggiornati | 5 |

Attenzione: la PR [#50 (Deep Sky)](https://github.com/IndiependentSet/stargazer/pull/50) è aperta e tocca anch'essa
`StargazerApp.tsx` e `copy.ts`. Chi arriva secondo dovrà sistemare i conflitti.

## 7. Gli agenti

Le definizioni sono in `.claude/agents/`. La sessione principale coordina, fa i commit ed è l'unica a fare push.

| Agente | Compito | Può modificare file |
|---|---|---|
| `payments-backend` | Fasi 1 e 2 | Sì: `sql/`, `supabase/`, il workflow |
| `payments-app` | Fasi 3 e 4 | Sì: `src/` |
| `payments-reviewer` | Cerca modi di sbloccare senza pagare, di pagare senza sbloccare, e differenze da questo piano | No |
| `payments-verifier` | Esegue i criteri della sezione 8 e riporta l'output vero | No |

Ciclo per fase: scrive → verifica → revisione → corregge, al massimo 3 giri. Dopo il terzo ci si ferma e si spiega il
problema. Ci si ferma anche se serve una scelta non scritta qui. Gli agenti non fanno mai il merge, non toccano la
produzione, non accendono i pagamenti, non usano chiavi vere e non saltano un test per far diventare verde la CI.

**Messaggio per farli partire:**

> Esegui `plan-payments.md` dalla fase 1 alla 6 usando gli agenti `payments-*`. Segui il ciclo della sezione 7, fai un
> commit per fase e apri le PR in bozza della sezione 6 quando i loro criteri sono verdi. Non fare il merge.

## 8. Criteri di accettazione

Automatici, a ogni fase:
- [ ] `npm run check` verde; gli snapshot di determinismo non sono nel diff.
- [ ] Tutte le migrazioni si applicano da zero e una seconda esecuzione non trova niente da fare.
- [ ] Tutti i controlli SQL verdi, compresi quelli vecchi.

Controlli SQL nuovi. A pagamenti **spenti**:
- [ ] Voyage 1–100, Rush e Tonight si comportano come oggi.

A pagamenti **accesi**, un giocatore gratuito:
- [ ] ottiene i livelli 1–10 e un rifiuto `PT402` sull'11, anche da non registrato;
- [ ] non legge `pool_levels`, `pool_pick` né una notte più vecchia di ieri;
- [ ] apre 3 partite Rush e non la quarta, anche con due richieste insieme;
- [ ] non può scrivere in `entitlements`, chiamare `apply_entitlements` o accendere i pagamenti;
- [ ] non può registrare un livello oltre il 10 né una notte passata.

A pagamenti accesi, chi ha pagato:
- [ ] `plus` apre archivio e Voyage; `voyage` apre solo il Voyage;
- [ ] `plus` scaduto non apre più niente; `voyage` resta;
- [ ] anche con `plus` le partite Rush che contano restano 3;
- [ ] un risultato d'archivio non cambia streak, classifiche o statistiche;
- [ ] la fotografia dà il Voyage a chi era oltre il 10, e non a chi scrive un risultato dopo.

Funzioni server:
- [ ] firma errata o mancante: 401 e nessuna scrittura;
- [ ] stesso evento due volte, o eventi in ordine inverso: stesso risultato finale;
- [ ] rimborso: il diritto sparisce; disdetta: resta fino alla scadenza;
- [ ] RevenueCat non risponde: 5xx, e i diritti esistenti non si toccano.

App:
- [ ] a pagamenti spenti non compare nessuna offerta e il codice di RevenueCat non viene scaricato;
- [ ] i 15 passi della demo funzionano a 390×844 e 375×667, in verticale e in orizzontale;
- [ ] pagamento annullato o fallito: si torna dov'era, con un messaggio chiaro;
- [ ] pagamento riuscito ma diritto non ancora arrivato: "stiamo sbloccando", con un nuovo tentativo.

## 9. Cosa devi fare tu

Per scrivere il codice (fasi 1–4) non serve niente. Il resto:

**Per la prova con la sandbox (fase 5)**
1. Creare l'account RevenueCat e collegare Stripe.
2. Creare i prodotti: mensile e annuale (prova di 7 giorni) legati al diritto `plus`, Voyage legato al diritto `voyage`.
3. Permettere all'ambiente cloud di raggiungere `api.revenuecat.com` e gli host di pagamento. Oggi sono bloccati, come
   `www.revenuecat.com`: per questo piano ho letto la documentazione solo tramite la ricerca web.

**Prima del merge**

4. Aggiungere all'ambiente `production` di GitHub `SUPABASE_ACCESS_TOKEN` e `SUPABASE_PROJECT_ID`.
5. Mettere nei segreti delle funzioni Supabase la chiave segreta di RevenueCat e i segreti del webhook. Mai in chat o nel repo.

**Prima di accendere**

6. Con un commercialista: attività, IVA sulle vendite digitali in Europa, fatturazione.
7. Pagine di termini, privacy e rimborsi, compreso il diritto di recesso per i contenuti digitali.
8. Un acquisto vero di prova, rimborsato.
9. Avvisare i giocatori qualche settimana prima di cosa diventerà a pagamento.

## 10. Decisioni

Se non dici altro, vale la colonna "Proposta".

| | Domanda | Proposta |
|---|---|---|
| D1 | Chi è il venditore ufficiale: tu (Web Billing) o Stripe (Managed Payments)? | Costruire con Web Billing e decidere con il commercialista prima della fase 5. Va verificato se Managed Payments è disponibile per te e quanto costa |
| D2 | Meteor Rush senza accesso, a pagamenti accesi | Chiedere l'accesso, come già fa Voyage. Altrimenti uscire dall'account aggira il limite |
| D3 | Una partita Rush abbandonata conta tra le 3? | Sì, altrimenti si ricomincia finché non va bene |
| D4 | Dopo la disdetta, i livelli 11–100 già fatti si possono rigiocare? | No, ma stelle e progressi restano |
| D5 | Quando accendere | Dopo un lancio gratuito, quando ci sono abbastanza giocatori abituali |
| D6 | Quanti livelli del Voyage sono gratuiti, e la classifica? | **Deciso:** 10, tutta la Luna. La classifica resta su tutti i 100 livelli: chi compra può salire più in alto (300 stelle contro 30), ma le stelle vanno guadagnate giocando |

### Regole aggiunte dopo le revisioni

- **Rinnovo:** l'abbonamento vale ancora 24 ore dopo la scadenza, così chi paga non resta fuori mentre arriva la conferma.
- **Allenamento di Meteor Rush:** usa cieli di notti passate, mai quelli delle partite che contano. Altrimenti chi paga potrebbe impararli prima.
- **Rimborsi:** un controllo giornaliero rilegge gli acquisti da RevenueCat, perché il Voyage non scade e un avviso perso lo lascerebbe aperto.
- **Spegnere i pagamenti** non toglie l'archivio a chi ha già Stargazer+.
- **Prima di accendere** l'app nuova deve essere già online: quella di oggi chiede il primo livello di Rush prima di iniziare la partita, e verrebbe rifiutata.

### I passi per accendere, in ordine

1. Le quattro PR sono unite e online, e le funzioni server sono configurate (`app/supabase/functions/README.md`).
2. In RevenueCat, l'offerta corrente ha mensile, annuale e Voyage (`lifetime`, o un pacchetto di nome `voyage`).
3. Un acquisto di prova, un rinnovo, una disdetta e un rimborso in sandbox, con un account admin che non ha mai pagato davvero.
4. In Supabase il "Site URL" è l'indirizzo di produzione: altrimenti chi accede con Google da un'offerta non ci torna.
5. Decidere se pubblicare le notti più vecchie (`publish-daily.ts --day N`): l'archivio offre solo quelle salvate.
6. Impostare le pagine di termini, privacy e aiuto (`app/.env.example`).
7. `select public.enable_payments();` dall'editor SQL di Supabase.

## 11. Da verificare durante il lavoro

- Da quale notte parte davvero `daily_levels` in produzione: l'archivio può offrire solo quelle.
- I nomi esatti dei campi della firma del webhook e dello stato cliente, sulla documentazione ufficiale.
- Che l'SDK (1.84.2, letta da npm) offra davvero link di gestione, prezzi in euro e prova di 7 giorni come previsto.

## Fonti

- [Prezzi RevenueCat](https://www.revenuecat.com/pricing) · [RevenueCat Web](https://www.revenuecat.com/docs/web/overview)
- [Webhook](https://www.revenuecat.com/docs/integrations/webhooks) · [Tipi di evento](https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields)
- [IVA in Web Billing](https://www.revenuecat.com/docs/web/web-billing/tax) · [Stripe Managed Payments](https://www.revenuecat.com/docs/web/integrations/stripe/stripe-managed-payments)
- [Test in sandbox](https://www.revenuecat.com/docs/web/web-billing/testing) · [Deploy delle funzioni Supabase](https://supabase.com/docs/guides/functions/examples/github-actions)
