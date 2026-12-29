# AXIORETH Sentinel Voice — Twilio Voice AI Hackathon (Track 1)

Real-time, voice-first incident and fraud-audit hotline built by **AXIORETH LTD** (UK Company No. 17652441) using **Twilio ConversationRelay** and **Twilio Media Streams** with **zero external npm dependencies** (pure Node.js >=20).

## Features
- **Twilio ConversationRelay Webhook** (`/twiml/conversation-relay` + WebSocket `/ws/conversation-relay`) for real-time low-latency conversational voice AI.
- **Twilio Media Streams Webhook** (`/twiml/media-streams` + WebSocket `/ws/media-streams`) compatible with **free Twilio Trial accounts** ($0, no credit card).
- **Judge Outbound Call Trigger** (`POST /api/trigger-call`) + live browser Voice Hotline Simulator at `/`.
- **Deterministic CPU Triage & SHA-256 Receipts:** Runs split-conformal 3-tier risk triage (`AUTO_APPROVE`, `ANALYST_REVIEW`, `ESCALATE`) in microseconds and commits real SHA-256 cryptographic receipts.

## Quick Start ($0)
```bash
npm test
npm start
# Open http://localhost:3000
```

## Connect to Your Free Twilio Number
1. Deploy free (e.g., Render Web Service or Cloudflare Tunnel: `cloudflared tunnel --url http://localhost:3000`).
2. Set environment variables: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `PUBLIC_BASE_URL`.
3. In Twilio Console -> Phone Numbers -> Voice Configuration, point **A call comes in** to:
   - `https://<your-host>/twiml/conversation-relay` (with free $25 Hackathon Promo Code), or
   - `https://<your-host>/twiml/media-streams` (on free Twilio Trial).
