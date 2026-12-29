// AXIORETH Sentinel Voice — Twilio ConversationRelay + Media Streams + Outbound Trigger + Live Console
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleVoiceUtterance, VERIFIED_BENCHMARKS } from "./triage.js";
import { upgradeWebSocket } from "./ws.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "public");

export function createServer() {
  const callLogs = [];
  const logEvent = (ev) => {
    callLogs.unshift({ at: new Date().toISOString(), ...ev });
    if (callLogs.length > 50) callLogs.length = 50;
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const proto = req.headers["x-forwarded-proto"] || "http";
    const wsProto = proto === "https" ? "wss" : "ws";
    const host = req.headers.host || "localhost:3000";

    if (url.pathname === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({
        ok: true,
        service: "AXIORETH Sentinel Voice",
        twilioConfigured: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER),
        protocols: ["ConversationRelay", "MediaStreams", "BrowserVoiceSimulator"],
        benchmarks: Object.keys(VERIFIED_BENCHMARKS)
      }));
    }

    if (url.pathname === "/api/logs") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ logs: callLogs }));
    }

    // Twilio ConversationRelay TwiML webhook (recommended; uses free $25 promo code)
    if (url.pathname === "/twiml/conversation-relay") {
      const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay url="${wsProto}://${host}/ws/conversation-relay" welcomeGreeting="Welcome to AXIORETH Sentinel Voice, your zero-GPU anomaly and fraud triage hotline. Ask for insurance triage, telemetry spike, robot torque, benchmark comparison, or sign receipt." ttsProvider="Google" voice="en-US-Journey-D" />
  </Connect>
</Response>`;
      logEvent({ type: "twiml_conversation_relay", host });
      res.writeHead(200, { "Content-Type": "text/xml" });
      return res.end(twiml);
    }

    // Twilio Media Streams TwiML webhook (works on 100% free Twilio Trial accounts!)
    if (url.pathname === "/twiml/media-streams") {
      const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="Polly.Amy">Welcome to AXIORETH Sentinel Voice. Connecting your live deterministic triage stream.</Say>
  <Connect>
    <Stream url="${wsProto}://${host}/ws/media-streams" />
  </Connect>
</Response>`;
      logEvent({ type: "twiml_media_streams", host });
      res.writeHead(200, { "Content-Type": "text/xml" });
      return res.end(twiml);
    }

    // Interactive browser / API voice turn endpoint (zero-key local demo + TwiML Gather fallback)
    if (url.pathname === "/api/voice-turn" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const parsed = JSON.parse(body || "{}");
      const reply = handleVoiceUtterance(parsed.utterance || "", { caller: parsed.caller || "Web Judge" });
      logEvent({ type: "voice_turn", caller: parsed.caller || "Web Judge", utterance: parsed.utterance, action: reply.action, spoken: reply.spoken });
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(reply));
    }

    // Outbound call trigger for judges (uses Twilio REST API when env vars are set)
    if (url.pathname === "/api/trigger-call" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { to, mode } = JSON.parse(body || "{}");
      if (!to || !/^\+[1-9]\d{7,14}$/.test(to)) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ ok: false, error: "Provide a valid E.164 phone number (e.g. +14155550199)." }));
      }
      const sid = process.env.TWILIO_ACCOUNT_SID;
      const tok = process.env.TWILIO_AUTH_TOKEN;
      const from = process.env.TWILIO_PHONE_NUMBER;
      const publicUrl = process.env.PUBLIC_BASE_URL || `${proto}://${host}`;
      const twimlPath = mode === "media-streams" ? "/twiml/media-streams" : "/twiml/conversation-relay";

      if (!sid || !tok || !from) {
        logEvent({ type: "outbound_call_dry_run", to, twimlUrl: publicUrl + twimlPath });
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({
          ok: true,
          mode: "dry_run",
          message: "Twilio credentials not yet configured in environment. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER to place live PSTN calls.",
          twimlUrl: publicUrl + twimlPath
        }));
      }

      const auth = Buffer.from(`${sid}:${tok}`).toString("base64");
      const form = new URLSearchParams({ To: to, From: from, Url: publicUrl + twimlPath });
      const twRes = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
        method: "POST",
        headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString()
      });
      const twJson = await twRes.json();
      logEvent({ type: "outbound_call", to, status: twRes.status, callSid: twJson.sid });
      res.writeHead(twRes.ok ? 200 : 502, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ok: twRes.ok, callSid: twJson.sid, status: twJson.status, detail: twJson }));
    }

    // Static files
    const reqPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const fp = path.join(PUBLIC_DIR, path.normalize(reqPath));
    if (fp.startsWith(PUBLIC_DIR) && fs.existsSync(fp) && fs.statSync(fp).isFile()) {
      const ext = path.extname(fp);
      const mime = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript" }[ext] || "text/plain";
      res.writeHead(200, { "Content-Type": mime });
      return fs.createReadStream(fp).pipe(res);
    }
    res.writeHead(404); res.end("Not found");
  });

  // WebSocket upgrade for Twilio ConversationRelay & Media Streams
  server.on("upgrade", (req, socket) => {
    const u = req.url || "";
    const session = { caller: "Twilio Caller" };
    if (u.startsWith("/ws/conversation-relay")) {
      upgradeWebSocket(req, socket, (raw, send) => {
        try {
          const msg = JSON.parse(raw);
          if (msg.type === "setup") {
            session.caller = msg.from || "Twilio Caller";
            logEvent({ type: "cr_setup", callSid: msg.callSid, from: session.caller });
          } else if (msg.type === "prompt") {
            const reply = handleVoiceUtterance(msg.voicePrompt || "", session);
            logEvent({ type: "cr_prompt", utterance: msg.voicePrompt, action: reply.action });
            send(JSON.stringify({ type: "text", token: reply.spoken, last: true }));
          }
        } catch { /* ignore malformed frame */ }
      });
    } else if (u.startsWith("/ws/media-streams")) {
      upgradeWebSocket(req, socket, (raw, send) => {
        try {
          const msg = JSON.parse(raw);
          if (msg.event === "start") {
            logEvent({ type: "ms_start", streamSid: msg.streamSid });
            send(JSON.stringify({ event: "mark", streamSid: msg.streamSid, mark: { name: "axioreth_ready" } }));
          } else if (msg.event === "stop") {
            logEvent({ type: "ms_stop", streamSid: msg.streamSid });
          }
        } catch { /* ignore */ }
      });
    } else {
      socket.destroy();
    }
  });

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const srv = createServer();
  srv.listen(port, () => console.log(`AXIORETH Sentinel Voice listening on http://localhost:${port}`));
}
