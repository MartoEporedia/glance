# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**Glance** is a Firefox/Zen Browser extension (Manifest V3) that shows Google Calendar events in the toolbar popup and sends desktop notifications before upcoming Google Meet calls.

## Loading the extension for development

No build step required — load directly in Firefox:

```
about:debugging → This Firefox → Load Temporary Add-on → select manifest.json
```

To package or sign:
```bash
npm install -g web-ext
web-ext build    # creates a zip
web-ext sign     # requires Mozilla AMO API key
```

## Architecture

The extension has two independent execution contexts that communicate via `browser.runtime.sendMessage`:

### `background/worker.js` (service worker, MV3 module)
The persistent brain. Handles:
- **OAuth flow**: PKCE + `browser.identity.launchWebAuthFlow`, token exchange with Google, token refresh (5-minute buffer before expiry)
- **Calendar polling**: `poll_calendar` alarm fires every 5 min → `fetchTodayEvents()` fetches `/calendars/primary/events` for each connected account, merges and caches results in `storage.local`
- **Meet notifications**: `check_meetings` alarm fires every 1 min → `checkUpcomingMeetings()` reads cache, fires `browser.notifications.create` at configurable offsets before event start, tracks fired notifications in `notified_events` to avoid duplicates
- **Badge**: updates toolbar icon badge count with number of upcoming meets (< 15 min)
- **Multi-account**: iterates over all stored accounts; each event ID is prefixed with `accountId:` to avoid collisions

Event object shape stored in `events_cache`:
```js
{ id, eventId, accountId, accountEmail, accountName, title, start, end, meetLink, allDay, color, location }
```

### `popup/popup.js` + `popup/popup.html` + `popup/popup.css`
The UI. Three views toggled by `showView('login' | 'events' | 'settings')`:
- **login**: shown when no accounts connected
- **events**: shows today's events grouped (all-day first, then timed with timeline). Upcoming meets (< 15 min) get a prominent "Entra" card at top
- **settings**: notification config (lead_minutes, count, interval_minutes), connected accounts list, redirect URI display for OAuth setup

Popup always reads from cache first (`GET_CACHED_EVENTS`), triggers background refresh if cache is stale (> 10 min).

## Key implementation details

- **`DEBUG_MODE = false`** in both `worker.js` and `popup.js`. Debug message handlers (`TEST_NOTIFICATION`, `FORCE_CHECK_MEETINGS`, `GET_DEBUG_STATUS`, etc.) are gated on this flag and inert in production.
- The `client_id` (`DEFAULT_CLIENT_ID`) is hardcoded in `worker.js`. No `client_secret` is stored — the flow uses PKCE only.
- Notification targets (meet URL per notification ID) are stored in `notification_targets` in `storage.local` and consumed on click to open the Meet tab.
- The worker self-initializes on load via an IIFE (`initPollingIfLoggedIn()`), in addition to `onStartup` and `onInstalled` listeners, to handle worker restarts.
- `storage.local` keys: `oauth_config`, `accounts`, `logged_in`, `events_cache`, `events_updated`, `notified_events`, `notification_targets`

## OAuth setup requirement

The extension requires a Google Cloud OAuth client ID configured with the redirect URI from `browser.identity.getRedirectURL()`. During development, the Google account must be added as a test user in the OAuth consent screen.
