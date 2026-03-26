# Glance
![License](https://img.shields.io/badge/license-MIT-orange.svg?style=flat)
![Last Commit](https://img.shields.io/github/last-commit/MartoEporedia/glance)
![Repo Size](https://img.shields.io/github/repo-size/MartoEporedia/glance)
![Issues](https://img.shields.io/github/issues/MartoEporedia/glance)

A Firefox / Zen Browser extension that brings Google Calendar to your toolbar — with smart notifications for upcoming video calls.

- **Day at a glance** — click the icon to see today's events
- **Automatic notifications** before upcoming calls (configurable timing)
- **Badge** on the toolbar icon with the count of imminent calls (< 15 min)
- **One-click join** from the popup or the desktop notification

Supports Google Meet, Zoom, Microsoft Teams, Webex, GoToMeeting, Jitsi, Whereby, BlueJeans, and Amazon Chime links — detected from event descriptions, locations, and calendar conference data.

---

## Installation

### 1. Set up Google Cloud Console

1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Create a new project (e.g. `Glance`)
3. **API & Services → Library** → search for and enable **Google Calendar API**
4. **API & Services → Credentials → Create Credentials → OAuth client ID**
   - Application type: **Web application**
   - Name: `Glance Extension`
   - **Authorized redirect URIs**: add exactly the URI shown in the extension's settings
     (in Zen/Firefox typically `https://<hash>.extensions.allizom.org/`)
5. Make sure the **Client ID** in Google Cloud matches the one embedded in the extension.

> During development, add your Google account as a test user under
> **OAuth consent screen → Test users**

### 2. Install the extension

**Temporary (developer mode):**

```
about:debugging → This Firefox → Load Temporary Add-on
```

Select the `manifest.json` file in the extension folder.

**Permanent (signed):**

```bash
npm install -g web-ext
web-ext build    # creates a zip
web-ext sign     # requires a Mozilla AMO API key
```

### 3. First-time setup

1. Click the settings icon in the extension popup
2. Copy the **Redirect URI** shown and add it to Google Cloud Console exactly as-is
3. Configure notification settings and save
4. Click **Sign in with Google**
5. Grant read-only Calendar access

---

## Project structure

```
glance/
├── manifest.json
├── icons/
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
├── background/
│   └── worker.js          # OAuth, calendar polling, alarms, notifications
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
└── cloudflare-worker/
    ├── worker.js          # OAuth token exchange proxy
    └── wrangler.toml
```

## Permissions

| Permission | Purpose |
|---|---|
| `identity` | Google OAuth flow |
| `alarms` | Periodic calendar polling (every 5 min) and meeting checks (every 1 min) |
| `notifications` | Desktop notifications before upcoming calls |
| `storage` | Event cache, OAuth tokens, notification settings |
| `https://www.googleapis.com/*` | Google Calendar API |
| `https://glance-oauth.martorana.workers.dev/` | OAuth token exchange proxy |

## Privacy

No data is sent to any third-party server beyond the necessary calls to Google OAuth and the Google Calendar API. The OAuth token exchange is handled by a self-hosted Cloudflare Worker that never persists tokens.

Only the following data is stored locally in `browser.storage.local`:

- OAuth tokens and expiry metadata
- Connected account list (email, name, profile picture)
- Today's event cache
- Notification preferences
