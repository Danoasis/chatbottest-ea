# WhatsApp Test Bot

Webhook backend for a WhatsApp Cloud API chatbot, used for a test show demo.
Deployed on Google Cloud Run.

> **Status: placeholder.** `server.js` is a minimal echo bot written to prove the
> infrastructure works end to end. The main developer's bot code will replace it.
> The Cloud Run service, secrets, and Meta configuration stay the same when it does —
> only the application code changes.

## What works today

| Path | Status |
|---|---|
| Meta → webhook (routing, HMAC signature, parse, `200`) | Verified |
| Outbound echo reply | Blocked on a phone-number formatting issue, see [Known issues](#known-issues) |

## Layout

| File | Purpose |
|---|---|
| `server.js` | Express webhook: `GET /webhook` verification, `POST /webhook` message handling |
| `Dockerfile` | Container build for Cloud Run |
| `.env.example` | The environment variables the app needs (no real values) |
| `DECISIONS.md` | Why the stack and configuration are what they are |
| `CLAUDE.md` | Operational notes for working in this repo |

## Deployment target

| | |
|---|---|
| GCP project | `whatsapp-test-bot-2026` (number `976200778512`) |
| Region | `us-central1` |
| Cloud Run service | `whatsapp-bot` |
| Service URL | `https://whatsapp-bot-976200778512.us-central1.run.app` |
| Webhook endpoint | `https://whatsapp-bot-976200778512.us-central1.run.app/webhook` |

Cloud Run also assigns `https://whatsapp-bot-kqgxccc46a-uc.a.run.app` to the same
service. Both work; either can be used in Meta's config.

## Configuration

Secrets live in **Secret Manager**, never in the repo or in environment files:

| Secret | Source |
|---|---|
| `VERIFY_TOKEN` | Invented locally; must match Meta → WhatsApp → Configuration → Webhook |
| `APP_SECRET` | Meta → Settings → Basic → App Secret |
| `WHATSAPP_TOKEN` | Meta → WhatsApp → API Setup |

Non-secret values are plain environment variables on the service:

| Variable | Value |
|---|---|
| `PHONE_NUMBER_ID` | `1238381739367061` |
| `GRAPH_API_VERSION` | `v21.0` |

The server **refuses to start** without `VERIFY_TOKEN` and `APP_SECRET`, so a missing
secret surfaces as a startup crash rather than a silently insecure endpoint.

## Meta setup

| | |
|---|---|
| App | `test` (ID `1285677413512443`) |
| WhatsApp Business Account | `Test WhatsApp Business Account` (ID `1510067827591014`) |
| Test number | `+1 555-659-2637` (phone number ID `1238381739367061`) |

The business account **must be subscribed to the app** for real messages to reach the
webhook. Verify with:

```bash
GET https://graph.facebook.com/v21.0/1510067827591014/subscribed_apps
```

App `1285677413512443` must appear in the response. See [Known issues](#known-issues)
for why this is easy to get wrong.

## Deploy

```powershell
gcloud run deploy whatsapp-bot --source . --region us-central1 --allow-unauthenticated --set-env-vars "PHONE_NUMBER_ID=1238381739367061,GRAPH_API_VERSION=v21.0" --set-secrets "VERIFY_TOKEN=VERIFY_TOKEN:latest,APP_SECRET=APP_SECRET:latest,WHATSAPP_TOKEN=WHATSAPP_TOKEN:latest"
```

`--allow-unauthenticated` is required: Meta's servers call the webhook without Google
credentials.

## Test

```powershell
# Health check
curl https://whatsapp-bot-976200778512.us-central1.run.app/

# Logs
gcloud run services logs read whatsapp-bot --region us-central1
```

End to end: send a WhatsApp message from an allowlisted phone to `+1 555-659-2637`.
Expect `POST 200` and `Incoming from <number>: <text>` in the logs.

Note that the **Test button in Meta's dashboard does not exercise this path** — it
fires through Meta's own first-party app with a synthetic sender
(`16315551181`, "this is a text message") and can pass while real routing is broken.
Only a message from a real handset proves the integration.

## Known issues

**Argentine numbers fail on the reply.** WhatsApp reports Argentine senders *with* a
`9` after the country code (`549XXXXXXXXXX`) but expects sends *without* it
(`54XXXXXXXXXX`). The echo currently sends back to the `from` value verbatim and gets
`(#131030) Recipient phone number not in allowed list`. Inbound is unaffected. Fix is
to normalize the number before sending, or add the exact `9` form to the allowlist.

**The access token expires.** Temporary tokens from Meta → API Setup last about 24
hours. When one expires, inbound keeps working and replies start failing with `401`.
Add a new version of the `WHATSAPP_TOKEN` secret and redeploy, or switch to a
permanent System User token.

**`GRAPH_API_VERSION=v21.0` may be near end of life.** It dates from late 2024 and
Meta retires versions roughly two years after release. Confirm the current version in
the app dashboard.

**In Development mode, only allowlisted numbers can exchange messages** with the test
number. Add testers under Meta → WhatsApp → API Setup → "To".
