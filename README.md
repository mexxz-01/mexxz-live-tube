# PulseSub Live — Real-Time YouTube Subscriber Meter & Sub Alerts

Built for **@mexxz_editz** (and any YouTube creator) with live rolling odometer digits, Creator Award milestone progress, voice + banner subscriber announcements, and an OBS Browser Source overlay.

## Features
- **Zero-Key Live Channel Tracking**: Tracks `@mexxz_editz` (or any `@handle`, channel URL, or `UC...` ID) with real channel avatar, banner, subscriber count, and video count.
- **Named Subscriber Announcements (Visual + Spoken Voice)**: Pops an animated broadcast alert (`Welcome, <Name>!`), plays a chime, triggers confetti, and speaks the subscriber's name aloud via Web Speech API.
- **YouTube OAuth 2.0 Integration**: Connects your YouTube channel (`subscriptions.list?mySubscribers=true`) to announce real new public subscribers automatically.
- **Live Alert Webhook (`POST /api/alert`)**: Push named alerts from StreamElements, OBS scripts, or bots.
- **OBS Browser Source Overlay**: Transparent, Dark, or Chroma Green overlay (`?obs=1&bg=transparent&channel=@mexxz_editz`).

## Run Locally
```bash
node server.mjs
```
Then open `http://127.0.0.1:4173`.

## Connect YouTube Data API v3 & OAuth 2.0 (for Named Subscriber Alerts)
1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g. `PulseSub-Live`).
2. Go to **APIs & Services → Library**, search for **YouTube Data API v3**, and click **Enable**.
3. *(Optional API Key for exact view counts)*: Go to **Credentials → Create Credentials → API Key**, copy it, and paste it in the app under **API & Alerts → YouTube Data API v3 Key**.
4. *(For Named Subscriber Announcements)*:
   - Go to **APIs & Services → OAuth consent screen** → choose **External** → fill App Name (`PulseSub Live`) → add yourself as a **Test User** (your YouTube Google account email).
   - Go to **Credentials → Create Credentials → OAuth client ID → Web application**.
   - Under **Authorized redirect URIs**, add:
     `http://127.0.0.1:4173/auth/google/callback`
   - Copy the **Client ID** and **Client Secret**, open **API & Alerts** in the app, paste them in section 2, and click **Save & Sign in with YouTube**.
   - *(Note: YouTube only exposes names for subscribers who have their subscriptions set to public in YouTube privacy settings.)*

## Upload to GitHub (`MEXXZ-01`)
1. Install Git for Windows if not installed (`https://git-scm.com/download/win`).
2. Create a new empty repository on GitHub under your `MEXXZ-01` account (for example `youtube-sub-meter`).
3. Run inside the project folder:
```bash
git init
git add .
git commit -m "Initial commit: PulseSub Live YouTube subscriber meter"
git branch -M main
git remote add origin https://github.com/MEXXZ-01/youtube-sub-meter.git
git push -u origin main
```
*(Your `.pulsesub-secrets.json` and `.env` files are automatically excluded by `.gitignore` so your API keys and OAuth tokens are never uploaded.)*
