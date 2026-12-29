import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../src/server.js";

test("Twilio TwiML, deterministic triage, and SHA-256 receipt signing", async () => {
  const srv = createServer();
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const { port } = srv.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await (await fetch(base + "/api/health")).json();
    assert.equal(health.ok, true);

    const cr = await (await fetch(base + "/twiml/conversation-relay")).text();
    assert.match(cr, /<ConversationRelay/);

    const ms = await (await fetch(base + "/twiml/media-streams")).text();
    assert.match(ms, /<Stream/);

    const t1 = await (await fetch(base + "/api/voice-turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ utterance: "Run UK insurance claim triage" })
    })).json();
    assert.equal(t1.action, "triage_insurance");
    assert.ok(t1.data.counts.ESCALATE >= 3);

    const t2 = await (await fetch(base + "/api/voice-turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ utterance: "Sign cryptographic audit receipt" })
    })).json();
    assert.equal(t2.action, "sign_receipt");
    assert.equal(t2.data.sha256.length, 64);
  } finally {
    srv.close();
  }
});
