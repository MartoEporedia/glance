// Cal+Meet background worker
// Gestisce OAuth, polling Calendar, allarmi Meet

const SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/calendar.readonly'
].join(' ');

const DEFAULT_CLIENT_ID = '631577846016-u74p0q7v8f1aefj7tn18fiigbm1n3vla.apps.googleusercontent.com';
const WORKER_BASE_URL = 'https://glance-oauth.martorana.workers.dev';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const USERINFO_API = 'https://www.googleapis.com/oauth2/v3/userinfo';
const DEBUG_MODE = false;
const DEFAULT_NOTIFICATIONS = {
  lead_minutes: 10,
  count: 2,
  interval_minutes: 5
};

const debugState = {
  lastNotificationAttemptAt: null,
  lastNotificationCreatedId: null,
  lastNotificationError: null,
  lastNotificationTargetUrl: null,
  lastAlarmFiredAt: null,
  lastAlarmName: null,
  lastMeetingCheckAt: null,
  lastMeetingUpcomingCount: 0
};

// ─── OAuth ────────────────────────────────────────────────────────────────────

let oauthConfig = null;

async function getConfig() {
  if (oauthConfig) return oauthConfig;
  const data = await browser.storage.local.get('oauth_config');
  const stored = data.oauth_config || {};
  oauthConfig = {
    client_id: DEFAULT_CLIENT_ID,
    notifications: normalizeNotificationSettings(stored.notifications)
  };
  return oauthConfig;
}

async function saveConfig(config) {
  const nextConfig = {
    client_id: DEFAULT_CLIENT_ID,
    notifications: normalizeNotificationSettings(config?.notifications)
  };
  oauthConfig = nextConfig;
  await browser.storage.local.set({ oauth_config: nextConfig });
}


function normalizeNotificationSettings(settings) {
  const lead = Math.min(120, Math.max(1, Number(settings?.lead_minutes) || DEFAULT_NOTIFICATIONS.lead_minutes));
  const count = Math.min(20, Math.max(1, Number(settings?.count) || DEFAULT_NOTIFICATIONS.count));
  const interval = Math.min(60, Math.max(1, Number(settings?.interval_minutes) || DEFAULT_NOTIFICATIONS.interval_minutes));
  return {
    lead_minutes: lead,
    count,
    interval_minutes: interval
  };
}

async function getNotificationSettings() {
  const config = await getConfig();
  return normalizeNotificationSettings(config?.notifications);
}

function buildNotificationOffsets(settings) {
  const offsets = [];
  for (let i = 0; i < settings.count; i++) {
    const offset = settings.lead_minutes - i * settings.interval_minutes;
    if (offset > 0) offsets.push(offset);
  }
  return Array.from(new Set(offsets)).sort((a, b) => b - a);
}

async function getAccounts() {
  const data = await browser.storage.local.get('accounts');
  return data.accounts || [];
}

async function saveAccounts(accounts) {
  await browser.storage.local.set({
    accounts,
    logged_in: accounts.length > 0
  });
}


async function fetchUserProfile(accessToken) {
  const res = await fetch(USERINFO_API, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) throw new Error('Impossibile leggere il profilo Google: ' + res.status);
  return res.json();
}

async function getAccountAccessToken(account) {
  if (account.access_token && account.token_expiry && Date.now() < account.token_expiry - 300000) {
    return account.access_token;
  }

  if (!account.refresh_token) return null;

  try {
    const redirectUri = browser.identity.getRedirectURL();
    const state = Math.random().toString(36).slice(2);

    const refreshUrl = new URL(`${WORKER_BASE_URL}/refresh`);
    refreshUrl.searchParams.set('refresh_token', account.refresh_token);
    refreshUrl.searchParams.set('redirect_to',   redirectUri);
    refreshUrl.searchParams.set('ext_state',      state);

    const responseUrl = await browser.identity.launchWebAuthFlow({
      url: refreshUrl.toString(),
      interactive: false
    });

    const url = new URL(responseUrl);
    if (url.searchParams.get('state') !== state) return null;
    if (url.searchParams.get('error')) {
      console.warn('Refresh fallito per account', account.email || account.id, url.searchParams.get('error'));
      return null;
    }

    const newAccessToken = url.searchParams.get('access_token');
    if (!newAccessToken) return null;

    const expiresIn = parseInt(url.searchParams.get('expires_in') || '3600', 10);
    const accounts = await getAccounts();
    await saveAccounts(accounts.map(a => a.id !== account.id ? a : {
      ...a,
      access_token: newAccessToken,
      token_expiry: Date.now() + expiresIn * 1000
    }));
    return newAccessToken;
  } catch (e) {
    console.warn('Refresh fallito per account', account.email || account.id, e);
    return null;
  }
}

// OAuth flow via Cloudflare Worker: l'estensione non fa mai fetch diretti al worker.
// Il worker gestisce auth → Google → callback → token exchange → redirect all'estensione.
async function startOAuthFlow() {
  const state       = Math.random().toString(36).slice(2);
  const redirectUri = browser.identity.getRedirectURL();

  const authUrl = new URL(`${WORKER_BASE_URL}/auth`);
  authUrl.searchParams.set('redirect_to', redirectUri);
  authUrl.searchParams.set('ext_state',   state);

  let responseUrl;
  try {
    responseUrl = await browser.identity.launchWebAuthFlow({
      url: authUrl.toString(),
      interactive: true
    });
  } catch (e) {
    throw new Error('Login annullato o fallito: ' + e.message);
  }

  const url = new URL(responseUrl);
  if (url.searchParams.get('state') !== state) throw new Error('State mismatch, possibile CSRF');

  const error = url.searchParams.get('error');
  if (error) throw new Error(url.searchParams.get('error_description') || error);

  const accessToken = url.searchParams.get('access_token');
  if (!accessToken) throw new Error('Nessun access_token ricevuto');

  const refreshToken  = url.searchParams.get('refresh_token');
  const expiresIn     = parseInt(url.searchParams.get('expires_in') || '3600', 10);

  const profile   = await fetchUserProfile(accessToken);
  const accountId = profile.sub || profile.email;
  if (!accountId) throw new Error('Account Google non identificabile');

  const accounts = await getAccounts();
  const existing = accounts.find(a => a.id === accountId || (profile.email && a.email === profile.email));
  const merged = {
    id:            accountId,
    email:         profile.email   || existing?.email   || 'Account Google',
    name:          profile.name    || existing?.name    || profile.email || 'Account Google',
    picture:       profile.picture || existing?.picture || null,
    access_token:  accessToken,
    refresh_token: refreshToken    || existing?.refresh_token || null,
    token_expiry:  Date.now() + expiresIn * 1000
  };

  const nextAccounts = existing
    ? accounts.map(a => (a.id === existing.id ? merged : a))
    : [...accounts, merged];

  await saveAccounts(nextAccounts);
  await schedulePolling();
  await fetchTodayEvents();

  return {
    ok: true,
    account: { id: merged.id, email: merged.email, name: merged.name, picture: merged.picture }
  };
}

async function logout() {
  await browser.storage.local.remove([
    'accounts', 'logged_in', 'events_cache', 'notified_events'
  ]);
  await browser.alarms.clear('poll_calendar');
  await browser.alarms.clear('check_meetings');
  await browser.action.setBadgeText({ text: '' });
}

async function removeAccount(accountId) {
  const accounts = await getAccounts();
  const nextAccounts = accounts.filter(a => a.id !== accountId);
  await saveAccounts(nextAccounts);

  if (nextAccounts.length === 0) {
    await browser.storage.local.remove(['events_cache', 'events_updated', 'notified_events']);
    await browser.action.setBadgeText({ text: '' });
    await browser.alarms.clear('poll_calendar');
    await browser.alarms.clear('check_meetings');
    return { ok: true, accounts: [] };
  }

  await fetchTodayEvents();
  return {
    ok: true,
    accounts: nextAccounts.map(a => ({
      id: a.id,
      email: a.email,
      name: a.name,
      picture: a.picture
    }))
  };
}

// ─── Calendar API ─────────────────────────────────────────────────────────────

async function fetchTodayEvents() {
  const accounts = await getAccounts();
  if (!accounts.length) return [];

  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  
  const params = new URLSearchParams({
    timeMin: startOfDay.toISOString(),
    timeMax: endOfDay.toISOString(),
    conferenceDataVersion: '1',
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '20'
  });
  
  const mergedEvents = [];

  for (const account of accounts) {
    const token = await getAccountAccessToken(account);
    if (!token) continue;

    const res = await fetch(`${CALENDAR_API}/calendars/primary/events?${params}`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (!res.ok) {
      if (res.status === 401) {
        const allAccounts = await getAccounts();
        const cleaned = allAccounts.map(a => {
          if (a.id !== account.id) return a;
          return { ...a, access_token: null, token_expiry: null };
        });
        await saveAccounts(cleaned);
      }
      continue;
    }

    const data = await res.json();
    const accountEvents = (data.items || []).map(e => ({
      id: `${account.id}:${e.id}`,
      eventId: e.id,
      accountId: account.id,
      accountEmail: account.email || null,
      accountName: account.name || null,
      title: e.summary || '(Senza titolo)',
      start: e.start?.dateTime || e.start?.date,
      end: e.end?.dateTime || e.end?.date,
      meetLink: extractMeetLink(e),
      allDay: !e.start?.dateTime,
      color: e.colorId || null,
      location: e.location || null
    }));
    mergedEvents.push(...accountEvents);
  }

  mergedEvents.sort((a, b) => {
    const aTime = a.start ? new Date(a.start).getTime() : 0;
    const bTime = b.start ? new Date(b.start).getTime() : 0;
    return aTime - bTime;
  });
  
  await browser.storage.local.set({
    events_cache: mergedEvents,
    events_updated: Date.now()
  });
  
  return mergedEvents;
}

// Pattern per le principali piattaforme di videoconferenza
const MEETING_URL_PATTERNS = [
  /https:\/\/meet\.google\.com\/[a-z0-9\-]+/i,
  /https:\/\/[\w-]+\.zoom\.us\/j\/\d+[^\s<"]*/i,
  /https:\/\/zoom\.us\/j\/\d+[^\s<"]*/i,
  /https:\/\/teams\.microsoft\.com\/l\/meetup-join\/[^\s<"]*/i,
  /https:\/\/teams\.live\.com\/meet\/[^\s<"]*/i,
  /https:\/\/[\w-]+\.webex\.com\/(?:meet|join)\/[^\s<"]*/i,
  /https:\/\/webex\.com\/meet\/[^\s<"]*/i,
  /https:\/\/gotomeet\.me\/[^\s<"]*/i,
  /https:\/\/global\.gotomeeting\.com\/join\/\d+[^\s<"]*/i,
  /https:\/\/meet\.jit\.si\/[^\s<"]*/i,
  /https:\/\/whereby\.com\/[^\s<"]*/i,
  /https:\/\/bluejeans\.com\/\d+[^\s<"]*/i,
  /https:\/\/app\.chime\.aws\/meetings\/[^\s<"]*/i,
];

function extractMeetLink(event) {
  if (event.hangoutLink) return event.hangoutLink;

  // Controlla conferenceData (supporta Meet, Zoom, Teams e altri con add-on)
  if (event.conferenceData?.entryPoints) {
    const video = event.conferenceData.entryPoints.find(e => e.entryPointType === 'video');
    if (video) return video.uri;
  }

  // Fallback: cerca nella descrizione e nella location
  const text = (event.description || '') + ' ' + (event.location || '');
  for (const pattern of MEETING_URL_PATTERNS) {
    const match = text.match(pattern);
    if (match) return match[0];
  }
  return null;
}

// ─── Notifiche Meet ────────────────────────────────────────────────────────────

async function checkUpcomingMeetings() {
  const stored = await browser.storage.local.get(['events_cache', 'events_updated', 'notified_events']);
  let events = stored.events_cache || [];
  const notified = stored.notified_events || {};
  const settings = await getNotificationSettings();
  const notifyOffsets = buildNotificationOffsets(settings);

  // Non dipendere dal popup: se cache assente/vecchia, aggiorna dal Calendar API.
  const cacheStale = !stored.events_updated || (Date.now() - stored.events_updated > 5 * 60 * 1000);
  if (!events.length || cacheStale) {
    try {
      const refreshed = await fetchTodayEvents();
      events = refreshed || [];
    } catch (e) {
      console.error('Refresh eventi durante check notifiche fallito:', e);
    }
  }
  
  const now = Date.now();
  debugState.lastMeetingCheckAt = now;
  let changedNotified = false;
  
  let upcomingCount = 0;
  let nextMeeting = null;

  const validPrefixes = new Set(events.map(e => `${e.id}|`));
  for (const key of Object.keys(notified)) {
    if (!Array.from(validPrefixes).some(prefix => key.startsWith(prefix))) {
      delete notified[key];
      changedNotified = true;
    }
  }
  
  for (const event of events) {
    if (!event.start || event.allDay) continue;
    
    const startTime = new Date(event.start).getTime();
    const timeUntil = startTime - now;
    
    // Conta meeting imminenti (prossime 15 min)
    if (timeUntil > 0 && timeUntil < 15 * 60 * 1000) {
      upcomingCount++;
      if (!nextMeeting || startTime < new Date(nextMeeting.start).getTime()) {
        nextMeeting = event;
      }
    }
    
    // Notifiche multiple configurabili prima del Meet
    if (event.meetLink && timeUntil > 0) {
      for (const offsetMin of notifyOffsets) {
        const threshold = offsetMin * 60 * 1000;
        const notifyKey = `${event.id}|${offsetMin}`;
        if (timeUntil <= threshold && !notified[notifyKey]) {
          const minutesLeft = Math.max(1, Math.round(timeUntil / 60000));
          const notifEventId = encodeURIComponent(event.id);
          const notificationId = `meet_${notifEventId}_${offsetMin}`;
          const accountSuffix = event.accountEmail ? ` (${event.accountEmail})` : '';

          try {
            debugState.lastNotificationAttemptAt = Date.now();
            debugState.lastNotificationError = null;
            await browser.notifications.create(notificationId, {
              type: 'basic',
              iconUrl: browser.runtime.getURL('icons/icon48.png'),
              title: `Call tra ${minutesLeft} min`,
              message: `${event.title}${accountSuffix}`
            });
            debugState.lastNotificationCreatedId = notificationId;
          } catch (e) {
            debugState.lastNotificationError = String(e?.message || e);
            console.error('Create notification failed:', e);
            continue;
          }

          await saveNotificationTarget(notificationId, event.meetLink);

          notified[notifyKey] = true;
          changedNotified = true;
        }
      }
    }
  }

  if (changedNotified) {
    await browser.storage.local.set({ notified_events: notified });
  }
  
  // Aggiorna badge
  if (upcomingCount > 0) {
    await browser.action.setBadgeText({ text: String(upcomingCount) });
    await browser.action.setBadgeBackgroundColor({ color: '#1a73e8' });
  } else {
    await browser.action.setBadgeText({ text: '' });
  }

  debugState.lastMeetingUpcomingCount = upcomingCount;
  
  return { nextMeeting, upcomingCount };
}

async function saveNotificationTarget(notificationId, url) {
  if (!notificationId || !url) return;
  const stored = await browser.storage.local.get('notification_targets');
  const targets = stored.notification_targets || {};
  targets[notificationId] = url;
  await browser.storage.local.set({ notification_targets: targets });
  debugState.lastNotificationTargetUrl = url;
}

async function consumeNotificationTarget(notificationId) {
  const stored = await browser.storage.local.get('notification_targets');
  const targets = stored.notification_targets || {};
  const url = targets[notificationId] || null;
  if (!url) return null;
  delete targets[notificationId];
  await browser.storage.local.set({ notification_targets: targets });
  return url;
}

async function resolveMeetUrlFromNotificationId(notifId) {
  const directUrl = await consumeNotificationTarget(notifId);
  if (directUrl) return directUrl;

  if (!notifId.startsWith('meet_')) return null;
  const rest = notifId.slice(5);
  const sep = rest.lastIndexOf('_');
  const rawEventId = sep >= 0 ? rest.slice(0, sep) : rest;
  const eventId = decodeURIComponent(rawEventId);
  const stored = await browser.storage.local.get('events_cache');
  const event = (stored.events_cache || []).find(e => e.id === eventId);
  return event?.meetLink || null;
}

async function openMeetFromNotification(notifId) {
  const url = await resolveMeetUrlFromNotificationId(notifId);
  if (url) {
    browser.tabs.create({ url });
  }
}

// Handler click notifica: apre il Meet
browser.notifications.onButtonClicked.addListener(async (notifId, btnIdx) => {
  await openMeetFromNotification(notifId);
});

// Click sulla notifica: apre direttamente il Meet
browser.notifications.onClicked.addListener(async (notifId) => {
  await openMeetFromNotification(notifId);
});

// ─── Polling ──────────────────────────────────────────────────────────────────

async function schedulePolling() {
  // Ricrea sempre gli allarmi per evitare stati zombie dopo reload/sospensione worker
  await browser.alarms.clear('poll_calendar');
  await browser.alarms.clear('check_meetings');
  await browser.alarms.create('poll_calendar', { delayInMinutes: 1, periodInMinutes: 5 });
  await browser.alarms.create('check_meetings', { delayInMinutes: 1, periodInMinutes: 1 });
}

async function initPollingIfLoggedIn() {
  const accounts = await getAccounts();
  if (!accounts.length) return;

  await schedulePolling();
  try {
    await fetchTodayEvents();
    await checkUpcomingMeetings();
  } catch (e) {
    console.error('Init polling error:', e);
  }
}

browser.alarms.onAlarm.addListener(async (alarm) => {
  debugState.lastAlarmFiredAt = Date.now();
  debugState.lastAlarmName = alarm.name;

  if (alarm.name === 'poll_calendar') {
    try { await fetchTodayEvents(); } catch (e) { console.error('Poll error:', e); }
  }
  if (alarm.name === 'check_meetings') {
    try { await checkUpcomingMeetings(); } catch (e) { console.error('Check error:', e); }
  }
});

browser.runtime.onStartup.addListener(async () => {
  await initPollingIfLoggedIn();
});

browser.runtime.onInstalled.addListener(async () => {
  await initPollingIfLoggedIn();
});

// ─── Messaggi dal popup ───────────────────────────────────────────────────────

browser.runtime.onMessage.addListener(async (msg) => {
  switch (msg.type) {
    case 'LOGIN': {
      try {
        const result = await startOAuthFlow();
        browser.notifications.create('login_success', {
          type: 'basic',
          iconUrl: browser.runtime.getURL('icons/icon48.png'),
          title: 'Glance — Account collegato',
          message: `Accesso effettuato come ${result.account.email}. Clicca sull'icona per vedere il calendario.`
        }).catch(() => {});
        return result;
      } catch (e) {
        browser.notifications.create('login_error', {
          type: 'basic',
          iconUrl: browser.runtime.getURL('icons/icon48.png'),
          title: 'Glance — Errore accesso',
          message: e.message || 'Accesso non riuscito.'
        }).catch(() => {});
        throw e;
      }
    }
    case 'LOGOUT':
      return logout();
    case 'GET_EVENTS':
      return fetchTodayEvents();
    case 'GET_CACHED_EVENTS': {
      const s = await browser.storage.local.get(['events_cache', 'events_updated', 'logged_in']);
      return s;
    }
    case 'SAVE_CONFIG':
      await saveConfig({
        notifications: normalizeNotificationSettings(msg.config.notifications)
      });
      return { ok: true };
    case 'GET_CONFIG':
      return getConfig();
    case 'GET_ACCOUNTS': {
      const accounts = await getAccounts();
      return accounts.map(a => ({
        id: a.id,
        email: a.email,
        name: a.name,
        picture: a.picture
      }));
    }
    case 'REMOVE_ACCOUNT':
      return removeAccount(msg.accountId);
    case 'TEST_NOTIFICATION': {
      if (!DEBUG_MODE) return { ok: false, reason: 'debug_disabled' };
      const testUrl = 'https://calendar.google.com/calendar/u/0/r';
      const notificationId = `meet_test_${Date.now()}`;
      debugState.lastNotificationAttemptAt = Date.now();
      debugState.lastNotificationError = null;
      try {
        await browser.notifications.create(notificationId, {
          type: 'basic',
          iconUrl: browser.runtime.getURL('icons/icon48.png'),
          title: 'Test notifica Glance',
          message: 'Le notifiche funzionano correttamente.'
        });
        debugState.lastNotificationCreatedId = notificationId;
      } catch (e) {
        debugState.lastNotificationError = String(e?.message || e);
        throw e;
      }
      await saveNotificationTarget(notificationId, testUrl);
      return { ok: true, notificationId };
    }
    case 'FORCE_CHECK_MEETINGS': {
      if (!DEBUG_MODE) return { ok: false, reason: 'debug_disabled' };
      await fetchTodayEvents();
      return checkUpcomingMeetings();
    }
    case 'GET_DEBUG_STATUS':
      if (!DEBUG_MODE) return { ok: false, reason: 'debug_disabled' };
      return { ...debugState };
    case 'GET_ALARMS_STATUS': {
      if (!DEBUG_MODE) return { ok: false, reason: 'debug_disabled' };
      const alarms = await browser.alarms.getAll();
      return alarms.map(a => ({
        name: a.name,
        scheduledTime: a.scheduledTime,
        periodInMinutes: a.periodInMinutes || null
      }));
    }
    case 'DEBUG_OPEN_LAST_TARGET': {
      if (!DEBUG_MODE) return { ok: false, reason: 'debug_disabled' };
      if (!debugState.lastNotificationTargetUrl) {
        return { ok: false, reason: 'no_target' };
      }
      await browser.tabs.create({ url: debugState.lastNotificationTargetUrl });
      return { ok: true, url: debugState.lastNotificationTargetUrl };
    }
    case 'CHECK_LOGIN': {
      const accounts = await getAccounts();
      return { logged_in: accounts.length > 0 };
    }
  }
});

// Init all'avvio
(async () => {
  await initPollingIfLoggedIn();
})();
