# Decisions

Running log of choices made while standing up the test server, and why.
Newest last. Dated 2026-08-15 unless noted.

---

## 1. Google Cloud over AWS and Azure

**Context.** Existing accounts on all three. Needed a cheap host for a WhatsApp
webhook serving a test show — spiky traffic, mostly idle.

**Decision.** GCP, Cloud Run.

**Why.** Meta requires a valid (non-self-signed) TLS certificate on the webhook, and
Cloud Run provides HTTPS on a `*.run.app` domain automatically, removing the whole
certificate problem. It scales to zero, so idle periods between test sessions cost
essentially nothing. Deployment is a single `gcloud run deploy` from source, versus
Lambda + API Gateway + IAM wiring on AWS or the resource-group ceremony on Azure.

**Rejected.** AWS EC2 and Azure VMs — always-on billing for a workload that is idle
almost all the time. AWS Lambda was close on cost but needed more moving parts.

---

## 2. Cloud Run over a VM with SSH

**Context.** The initial plan was a VM the main developer could SSH into to deploy code.

**Decision.** Stayed on Cloud Run; no SSH.

**Why.** Cloud Run has no persistent shell by design, so "give the developer SSH" and
"use Cloud Run" are incompatible. Weighed against a VM, Cloud Run avoids always-on
cost, OS patching, and manual certificate management. The developer workflow does not
actually need SSH: either push-to-deploy from a Git repo via Cloud Build, or
`gcloud run deploy` from their own machine with an IAM role. Both avoid handing out
server credentials and are easier to revoke.

**Open.** Which of those two workflows to use is not yet decided.

---

## 3. A new GCP project rather than reusing an existing one

**Decision.** Created `whatsapp-test-bot-2026`.

**Why.** Keeps cost attribution clean and makes teardown after the show a single
project deletion. The only existing project (`accesogmail-501803`) is unrelated.

**Note.** The default billing account was closed; a second, open account
(`01FDA0-005EF2-FCAA7C`) was linked instead.

---

## 4. Secret Manager rather than environment variables

**Decision.** `VERIFY_TOKEN`, `APP_SECRET`, and `WHATSAPP_TOKEN` live in Secret
Manager and are mounted into Cloud Run. `PHONE_NUMBER_ID` and `GRAPH_API_VERSION`
stay as plain environment variables.

**Why.** The three secrets are credentials; the other two are not, and treating them
as secrets adds friction with no benefit. Values were entered through the Cloud
Console rather than piped through the shell, keeping them out of PowerShell history.

---

## 5. The server refuses to start without its secrets

**Context.** The first draft read `VERIFY_TOKEN` from the environment and compared it
to Meta's query parameter. With the variable unset, both sides are `undefined`, and
`undefined === undefined` passes — any caller could verify the webhook. Signature
checking was also written as `if (APP_SECRET && ...)`, which silently disabled
authentication when the secret was missing.

**Decision.** Exit non-zero at startup if either is missing, and always check the
signature.

**Why.** Both bugs failed *open* on misconfiguration, which is the wrong direction for
a public endpoint. A container that will not boot is loud and obvious; an endpoint
that quietly accepts unsigned traffic is not.

---

## 6. Placeholder bot instead of waiting for the developer's code

**Decision.** Wrote a minimal echo bot to deploy immediately.

**Why.** It de-risks the infrastructure independently of the application: HTTPS, the
Meta handshake, signature verification, secret mounting, and message routing were all
proven before the real code exists. Every one of those is a shared dependency the
developer's code will inherit working. Replacing `server.js` requires no change to the
service, secrets, or Meta configuration.

---

## 7. Subscribed the app to the WhatsApp Business Account

**Context.** After deployment, Meta's dashboard Test button reached the webhook, but
real messages from a phone produced no server logs at all — not an error, complete
silence.

**Diagnosis.** `GET /1510067827591014/subscribed_apps` listed only Meta's
`WA DevX Webhook Events 1P App`. The project's own app (`test`, `1285677413512443`)
was absent. Webhook configuration and WABA subscription are separate settings, and
only the former had been done. The dashboard Test button fires through Meta's
first-party app, so it passed while real routing was broken — which is why the failure
looked so confusing.

**Decision.** `POST /1510067827591014/subscribed_apps`.

**Result.** Real messages began reaching the webhook immediately.

**Takeaway.** The dashboard Test button is not an end-to-end test. Only a message from
a real handset exercises the routing path. Four business accounts exist under
EstudiosApp; only `1510067827591014` holds the test number, so it is easy to configure
the wrong one.

---

## 8. Argentine number normalization — deferred

**Context.** Inbound works, but the echo reply fails with `(#131030) Recipient phone
number not in allowed list`. WhatsApp reports Argentine senders as `549XXXXXXXXXX`
(with a `9` after the country code) while sends are expected without it
(`54XXXXXXXXXX`).

**Options.** Normalize the number in code before sending, or add the exact `9` form to
the allowlist. Normalizing is preferred: it works for any Argentine tester without
dashboard changes, which matters as the team adds phones.

**Decision.** Deferred to 2026-08-16, to be handled alongside the main developer's
code rather than patched into placeholder code that is about to be replaced.
