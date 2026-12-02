# TCL Multi-Camera Studio — Architecture, OBS & TURN Setup Guide

## 1. Architecture Overview
- **Zero video stored in Supabase**: Video and audio travel directly between smartphones and viewers over **WebRTC (`RTCPeerConnection`)**.
- **Supabase Realtime Signaling**: Phones and viewers coordinate SDP offers, answers, and ICE candidates on scoped channels (`tcl-camera-room-1`, `-2`, `-3`) protected by per-session `signal_key` validation.
- **Persistent OBS Feeds**: Each viewer (`Camera Studio`, `Broadcast Control Room`, and `OBS /live/camera-output`) establishes its own direct WebRTC connection to each connected phone. Navigating between Admin pages or Broadcast Control Room does **not** drop OBS feeds.
- **Three Permanent Slots**: `CAMERA 01`, `CAMERA 02`, and `CAMERA 03` are fixed. Disconnecting Camera 02 never renumbers Camera 01 or Camera 03.
- **Single Primary Microphone**: Broadcast Control Room and Camera Studio enforce at most one active microphone (`primary_mic_slot`) on OBS `/live/camera-output` to eliminate echo and duplicate audio.

---

## 2. Two-Layer OBS Studio Setup (Zero Restart Switching)
Add **two separate 1920×1080 Browser Sources** in your OBS scene:

1. **Top Source (TCL Auction Graphics)**
   - URL: `/overlay?token=<OBS_OVERLAY_TOKEN>` *(issued in Admin → Settings → Live Broadcast Security)*
   - Width: `1920`, Height: `1080`
   - Transparent `rgba(0,0,0,0)` background showing player details, bids, timer, team purses, and SOLD/UNSOLD animations.
2. **Bottom Source (TCL Multi-Camera Output)**
   - URL: `/live/camera-output?token=<OBS_CAMERA_TOKEN>` *(issued in Camera Studio → OBS Camera Output Source)*
   - Width: `1920`, Height: `1080`
   - Transparent `rgba(0,0,0,0)` background rendering the selected camera(s) and layout (including all 10 layouts: full screens, split screens, 3-cam grid, Picture-in-Picture, and Auction + Main Cam).

Switching cameras or layouts in **Broadcast Control Room → Live Camera Control** updates OBS immediately without refreshing Browser Sources or interrupting a live YouTube stream.

---

## 3. Phone Setup (No App Required)
1. Open **Camera Studio** (`/camera-studio`) on your control laptop.
2. Click **Connect Camera 01** (or `02` / `03`) to generate a unique, revocable QR code.
3. Scan the QR code with the phone:
   - **iPhone**: Open in **Safari** (HTTPS required for camera permission).
   - **Android**: Open in **Chrome** (HTTPS required for camera permission).
4. Choose **720p** (recommended for stability) or **1080p**, **24 / 30 FPS**, and **Rear / Front** lens, then tap **Start Camera**.
5. Once live, tracks can be hot-swapped (front/rear or resolution) without dropping OBS.

---

## 4. STUN & TURN Server Requirements and Operating Costs

### When STUN Is Enough (Free — Enabled by Default)
The app includes public STUN servers (`stun:stun.l.google.com:19302`, `stun:stun1.l.google.com:19302`, `stun:stun.cloudflare.com:3478`):
- **All phones + OBS laptop on the same local Wi-Fi / venue router**: Direct local WebRTC connection succeeds over STUN (**\$0/month**).
- **Most standard home/office broadband networks** with cone NAT also succeed directly over STUN (**\$0/month**).

### When TURN Relay Is Required
**Carrier-grade NAT (mobile 4G/5G hotspots)** and strict corporate/hotel Wi-Fi firewalls often use **Symmetric NAT**, which blocks direct peer-to-peer WebRTC. In that case a **TURN server** relays the encrypted media packets cleanly.

### Bandwidth & Cost Estimate (3 Cameras Running Live)
- At **720p 30 FPS** (~1.0 Mbps per stream):
  - 3 phones streaming simultaneously to 1 OBS laptop (`3 × 1.0 Mbps = 3 Mbps` total, plus `1–3 Mbps` when Studio preview is open).
  - Over a **4-hour auction**: ~**1.8 GB per stream** (`~5.4 GB` total relayed if all 3 cameras sit behind symmetric NAT on separate 4G/5G hotspots).
- **Option A — Open-Source Self-Hosted `coturn` (Recommended Low-Cost Option)**
  - Deploy open-source `coturn` on a small VPS (e.g., Hetzner CX22 / DigitalOcean / AWS Lightsail ~**\$5–\$6/month**, usually includes `1–20 TB` outbound transfer).
  - Open UDP/TCP port `3478` and TLS `5349` (plus UDP relay range `49152–65535`).
- **Option B — Managed Free/Pay-As-You-Go TURN Services**
  - **Cloudflare Realtime TURN** / **Metered.ca Open Relay & TURN**: Typically include free starter tiers (`~10 GB–1 TB/month` free or **\$0.04–\$0.40/GB** thereafter — roughly **\$0.25–\$2.00 total** for an entire 4-hour tournament if all 3 cameras fall back to TURN!).
- **How to Add TURN Credentials Without Redeploying**:
  - Open **Camera Studio → STUN / TURN Network** and enter your TURN URL, Username, and Credential (or set `NEXT_PUBLIC_TURN_URL`, `NEXT_PUBLIC_TURN_USERNAME`, `NEXT_PUBLIC_TURN_CREDENTIAL` in Vercel).
