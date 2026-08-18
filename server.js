// Minimal WhatsApp Cloud API webhook — placeholder bot for test-show setup.
// Replace with the real bot logic once the dev repo is ready; the Cloud Run
// service, env vars, and secrets stay the same.

const express = require("express");
const crypto = require("crypto");

const app = express();

// Keep the raw body around so we can verify Meta's HMAC signature.
app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

const {
  VERIFY_TOKEN,        // must match what you paste into Meta's webhook config
  APP_SECRET,           // Settings -> Basic -> App Secret
  WHATSAPP_TOKEN,       // access token (temp or system-user)
  PHONE_NUMBER_ID,      // from WhatsApp -> API Setup
  GRAPH_API_VERSION = "v21.0",
} = process.env;

// Fail fast and loudly rather than booting into an insecure state: a missing
// VERIFY_TOKEN would otherwise compare undefined === undefined and let any
// caller verify the webhook, and a missing APP_SECRET would disable signature
// checking altogether.
for (const name of ["VERIFY_TOKEN", "APP_SECRET"]) {
  if (!process.env[name]) {
    console.error(`FATAL: ${name} is not set. Refusing to start.`);
    process.exit(1);
  }
}

// Health check (Cloud Run / you, hitting the root URL, should see this).
app.get("/", (_req, res) => res.status(200).send("WhatsApp test bot is up."));

// Step 1: Meta calls this once when you save the webhook config in the
// dashboard, to prove you control the endpoint.
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("Webhook verified.");
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// Step 2: Meta POSTs incoming messages/events here.
app.post("/webhook", async (req, res) => {
  // Verify the request really came from Meta using the App Secret.
  // APP_SECRET is guaranteed present by the startup check above.
  if (!isValidSignature(req)) {
    console.warn("Invalid webhook signature — rejecting.");
    return res.sendStatus(401);
  }

  // Ack immediately — Meta expects a fast 200 and will retry otherwise.
  res.sendStatus(200);

  try {
    const entry = req.body.entry?.[0];
    const change = entry?.changes?.[0]?.value;
    const message = change?.messages?.[0];
    if (!message) return; // status update or non-message event, ignore

    const from = message.from; // sender's WhatsApp number
    const text = message.text?.body ?? "(non-text message)";
    console.log(`Incoming from ${from}: ${text}`);

    if (WHATSAPP_TOKEN && PHONE_NUMBER_ID) {
      await sendWhatsAppMessage(from, `Echo: ${text}`);
    }
  } catch (err) {
    console.error("Error handling webhook payload:", err);
  }
});

function isValidSignature(req) {
  const signature = req.get("X-Hub-Signature-256");
  if (!signature || !req.rawBody) return false;
  const expected =
    "sha256=" +
    crypto.createHmac("sha256", APP_SECRET).update(req.rawBody).digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false; // length mismatch etc.
  }
}

async function sendWhatsAppMessage(to, body) {
  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${PHONE_NUMBER_ID}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      text: { body },
    }),
  });
  if (!res.ok) {
    console.error("Failed to send message:", res.status, await res.text());
  }
}

const port = process.env.PORT || 8080;
app.listen(port, () => console.log(`Listening on port ${port}`));
