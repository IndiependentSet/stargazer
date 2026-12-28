# Billing functions

What tells the database who has paid. Plan: `plan-payments.md` (repo root); tables and rules: `app/sql/`.

- `revenuecat-webhook`: RevenueCat calls it after every purchase, renewal, refund… It checks the call, reads the
  player's current state back from RevenueCat and stores it whole (`apply_entitlements`), then marks the event processed
  in `billing_events`. On any trouble it answers 5xx, changes nothing it isn't sure of, and RevenueCat tries again
  (5 times over about two and a half hours, then never: the other two are the way back). A payer whose profile isn't
  there yet keeps the event open; one whose account is deleted closes it.
- `billing-sync`: the app calls it (`supabase.functions.invoke('billing-sync', { method: 'POST' })`) right after a payment
  and from "Restore purchases". It does the same for the signed-in player only, 10 times in 10 minutes at most, and answers
  `{ ok: true }`; the app then reads `my_access()`. Refusals are `{ ok: false, error }`: `signed_out` 401,
  `origin_not_allowed` 403, `no_profile` 409, `too_many_requests` 429, `not_configured` 500, `try_again` 503.

- `billing-reconcile`: `.github/workflows/billing-reconcile.yml` calls it once a day (or by hand), with a secret of its own.
  It refreshes the players of events left unprocessed in the last 30 days, then those who hold something bought, longest
  unchecked first: a refund whose notice was lost is found here (the Voyage has no expiry of its own). One call takes a
  bounded batch and the workflow repeats it while there is more, up to 20 times; it stops when RevenueCat says to slow
  down. The answer is counts only: `failed` makes it a 502 and the job red; `no_profile` are payers still waiting for a
  profile, not a failure.

The work is in `_shared/`, plain TypeScript with everything outside passed in (`deps.ts`), so Vitest runs it against
fakes: `npx vitest run supabase`, and `npm run check` lints, type-checks and tests it with the rest. Only `_shared/deno.ts`
and the three `index.ts` need Deno and are left out of `tsc`: `npx deno check supabase/functions/*/index.ts` checks those.

## Setup

Nothing here is needed while payments are off. **Never put a value in the repo, an issue or a chat.**

1. **RevenueCat, entitlements**: name them exactly `plus` (monthly and yearly) and `voyage` (the one-off purchase). Any
   other name is ignored and logged. Customers are identified by their Supabase user id.
2. **RevenueCat, API keys**: create a *secret* key that works with the REST API **v1**.
3. **RevenueCat, Integrations → Webhooks**: add one with
   - URL `https://<project ref>.supabase.co/functions/v1/revenuecat-webhook`;
   - an Authorization header value: a long random string of your own (`openssl rand -hex 32`);
   - signing turned on; copy the signing secret;
   - both production and sandbox events, all event types.
4. **Supabase, Edge Functions → Secrets**:

   | Secret | Value |
   |---|---|
   | `REVENUECAT_SECRET_KEY` | the secret API key of step 2 |
   | `REVENUECAT_WEBHOOK_AUTHORIZATION` | the Authorization value of step 3, the whole of it |
   | `REVENUECAT_WEBHOOK_SIGNING_SECRET` | the signing secret of step 3 |
   | `BILLING_RECONCILE_SECRET` | a long random string of your own, not one used elsewhere |
   | `BILLING_ALLOWED_ORIGINS` | the game's origins, comma-separated, e.g. `https://game.example,http://localhost:5180`; no `*` |
   | `REVENUECAT_SIGNATURE_HEADER` | only if the signature's header has another name (below) |

   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are there already: Supabase provides them. With any but the last
   missing, the function that needs it refuses every call with a 500 and says so in its log.
5. **GitHub, environment `production`**: `SUPABASE_ACCESS_TOKEN` (an access token that may write edge functions),
   `SUPABASE_PROJECT_ID` (the project ref) and `BILLING_RECONCILE_SECRET` (the same value as in step 4). Then run *deploy-functions* once by hand; afterwards it runs whenever
   this folder changes on `main`. Until they are set, *deploy-functions* and
   *billing-reconcile* do nothing and stay green.

## Sending a test event

In RevenueCat, open the webhook and send a test event. It should show a 200, and the function's log (Supabase → Edge
Functions → revenuecat-webhook → Logs) says `test event received`. A test event stores nothing. Otherwise:

- 500, `a secret is not set`: step 4;
- 401, `wrong or missing Authorization`: the two values differ;
- 401, `no signature header`: signing is off, or the header has another name;
- 401, `bad or old signature`: the signing secret differs.

Then make a sandbox purchase as an admin (a sandbox purchase counts for admins only) and look at `billing_events`:
`processed_at` is set, and `entitlements` has the row with `environment = 'SANDBOX'`.

## Why no function uses `verify_jwt`

It is Supabase's own check, before the function runs. RevenueCat and the workflow have no session to show, and
`billing-sync` asks Supabase Auth about the session itself, which also notices one that was revoked. The gateway's check
is understood to know only the old shared-secret tokens, so with the newer signing keys it would turn every player
away. To be checked: which keys this project signs with. If the check is ever turned on, look first.

## To be checked against RevenueCat's documentation

Written without access to it:

- the signature header's name, taken to be `X-RevenueCat-Webhook-Signature`;
- that the signing secret is used as it is written (as text, not decoded from hex or base64);
- that a retry is signed again with a new timestamp. Search results over their documentation say so; if it kept the first
  one, every retry would be refused as too old (300 s) and only `billing-reconcile` would catch up, on what was stored;
- whether `GET /v1/subscribers/{id}` depends on `X-Is-Sandbox`. The functions ask both ways and join the answers;
- how a refund shows: the entitlement gone, or `refunded_at` on its purchase. Both take the access away; whether a
  *partial* refund also sets `refunded_at` is not known;
- that one entitlement names one product. Someone holding the same entitlement in sandbox and in production may have only
  one of the two reported, and a refunded yearly plan may hide a paid monthly one. The log warns when that may be
  happening (`still running`). Don't test with an account that has really paid.
