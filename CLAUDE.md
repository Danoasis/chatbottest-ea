# Working in this repo

WhatsApp Cloud API webhook on Cloud Run. See `README.md` for the full setup
(project, service, and Meta identifiers) and `DECISIONS.md` for why things are the way
they are.

## Running and testing

There is no local run loop: no dev server script, no test suite, and no emulator for
Meta's side of the integration. Cloud Run is the only environment where this code
actually executes, so **a deploy is the first real run of any change.** Do not describe
code as tested without having exercised the deployed endpoint.

The commands below need the `gcloud` CLI authenticated against an account with access
to the project in `README.md`. If a shell reports `gcloud` as not found, it is usually
a `PATH` problem in that shell rather than a missing install — check with
`gcloud version` in a freshly opened terminal before reinstalling anything.

## Common commands

Run from the repo root. `gcloud` syntax is the same in PowerShell and POSIX shells;
only the token example below differs.

```bash
# Deploy
gcloud run deploy whatsapp-bot --source . --region us-central1 --allow-unauthenticated \
  --set-env-vars "PHONE_NUMBER_ID=1238381739367061,GRAPH_API_VERSION=v21.0" \
  --set-secrets "VERIFY_TOKEN=VERIFY_TOKEN:latest,APP_SECRET=APP_SECRET:latest,WHATSAPP_TOKEN=WHATSAPP_TOKEN:latest"

# Logs — the raw query is more reliable than the `gcloud run services logs` wrapper
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="whatsapp-bot"' \
  --limit 20 --freshness=15m --project whatsapp-test-bot-2026 \
  --format="table(timestamp,httpRequest.requestMethod,httpRequest.status,textPayload)"
```

Graph API calls should read the token from Secret Manager rather than hardcoding or
echoing it:

```bash
# POSIX shell
TOKEN=$(gcloud secrets versions access latest --secret=WHATSAPP_TOKEN --project=whatsapp-test-bot-2026)
curl -s -H "Authorization: Bearer $TOKEN" \
  "https://graph.facebook.com/v21.0/1510067827591014/subscribed_apps"
```

```powershell
# PowerShell
$t = (gcloud secrets versions access latest --secret=WHATSAPP_TOKEN --project=whatsapp-test-bot-2026).Trim()
Invoke-RestMethod -Uri "https://graph.facebook.com/v21.0/1510067827591014/subscribed_apps" -Headers @{Authorization="Bearer $t"}
```

## Secrets

Three secrets live in Secret Manager: `VERIFY_TOKEN`, `APP_SECRET`, `WHATSAPP_TOKEN`.
Never write their values into repo files, including `.env.example`. Reading a secret to
make a diagnostic API call is reasonable, but say so rather than doing it silently.

New secret values are entered through the Cloud Console rather than piped through a
shell, which keeps them out of shell history.

## Debugging webhook delivery

When messages do not arrive, work outward from the server:

1. **Check the logs first.** Silence means the request was never made — the problem is
   at Meta, not in the code. An error in the logs means the opposite.
2. **Check `subscribed_apps` on the WABA.** The app must be listed. This has already
   caused one outage: only Meta's `WA DevX Webhook Events 1P App` was subscribed, so
   the dashboard Test button worked while real messages silently went nowhere.
3. **Watch for the wrong WABA.** The Meta business portfolio holds several business
   accounts; only `1510067827591014` has the test number. See `README.md`.

Meta's dashboard **Test button is not a valid end-to-end test** — it bypasses message
routing entirely. Only a message from a real handset proves the path.

## Conventions

- The startup check that exits when `VERIFY_TOKEN` or `APP_SECRET` are missing is
  deliberate. Do not weaken it to a warning — failing open on a webhook is worse than
  not booting.
- Always verify the `X-Hub-Signature-256` HMAC before trusting a payload.
- Reply `200` to Meta before doing any slow work; Meta retries on delay.
- `server.js` is placeholder code awaiting the main developer's implementation. Prefer
  small fixes over investing in its structure.
