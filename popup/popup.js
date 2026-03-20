// Cal+Meet — Popup script

const $ = id => document.getElementById(id);
const DEBUG_MODE = false;

function clampInt(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

// ─── Utils ────────────────────────────────────────────────────────────────────

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}

function formatDate(d) {
  return d.toLocaleDateString('it-IT', {
    weekday: 'long', day: 'numeric', month: 'long'
  });
}

function getRelativeTime(iso) {
  const now = Date.now();
  const t = new Date(iso).getTime();
  const diff = t - now;
  if (diff < 0) return null;
  const mins = Math.round(diff / 60000);
  if (mins <= 0) return 'adesso';
  if (mins < 60) return `tra ${mins} min`;
  const hrs = Math.round(mins / 60);
  return `tra ${hrs}h`;
}

function isEventCurrent(event) {
  if (event.allDay) return false;
  const now = Date.now();
  const start = new Date(event.start).getTime();
  const end = new Date(event.end).getTime();
  return now >= start && now <= end;
}

function isEventPast(event) {
  if (event.allDay) return false;
  return Date.now() > new Date(event.end).getTime();
}

function isUpcoming(event) {
  if (event.allDay || !event.meetLink) return false;
  const diff = new Date(event.start).getTime() - Date.now();
  return diff > 0 && diff < 15 * 60 * 1000;
}

// ─── View management ──────────────────────────────────────────────────────────

function showView(name) {
  ['login', 'events', 'settings'].forEach(v => {
    $(`view-${v}`).classList.toggle('hidden', v !== name);
  });
}

// ─── Header ───────────────────────────────────────────────────────────────────

function renderHeader() {
  const now = new Date();
  const days = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
  const months = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu',
                  'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  $('today-label').textContent =
    `${days[now.getDay()]} ${now.getDate()} ${months[now.getMonth()]}`;
}

// ─── Events rendering ─────────────────────────────────────────────────────────

function renderUpcomingMeet(events) {
  const upcoming = events.filter(isUpcoming);
  const section = $('upcoming-meet-section');
  const list = $('upcoming-meet-list');

  if (!upcoming.length) {
    section.classList.add('hidden');
    return;
  }

  section.classList.remove('hidden');
  list.innerHTML = upcoming.map(event => {
    const rel = getRelativeTime(event.start);
    const accountLabel = event.accountEmail ? ` · ${escapeHtml(event.accountEmail)}` : '';
    return `
      <div class="meet-card" onclick="openMeet('${escapeAttr(event.meetLink)}')">
        <div class="meet-icon">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path d="M15 10l5-3v10l-5-3V10z" fill="white"/>
            <rect x="3" y="7" width="12" height="10" rx="2" fill="white"/>
          </svg>
        </div>
        <div class="meet-card-info">
          <div class="meet-card-title">${escapeHtml(event.title)}</div>
          <div class="meet-card-time">${formatTime(event.start)} · ${rel}${accountLabel}</div>
        </div>
        <button class="meet-join-btn" onclick="event.stopPropagation(); openMeet('${escapeAttr(event.meetLink)}')">
          Entra
        </button>
      </div>`;
  }).join('');
}

function renderEvents(events) {
  const list = $('events-list');
  const noEvents = $('no-events');
  const countEl = $('events-count');

  // Separa all-day dagli altri
  const allDay = events.filter(e => e.allDay);
  const timed = events.filter(e => !e.allDay);

  const total = events.length;
  countEl.textContent = total === 0 ? 'Oggi' : `Oggi · ${total} event${total !== 1 ? 'i' : 'o'}`;

  if (total === 0) {
    noEvents.classList.remove('hidden');
    list.innerHTML = '';
    return;
  }

  noEvents.classList.add('hidden');

  let html = '';

  // All-day in cima
  allDay.forEach(event => {
    html += `
      <div class="event-item">
        <div class="event-time-col"></div>
        <div class="event-dot-col">
          <div class="event-dot"></div>
        </div>
        <div class="event-content">
          <div class="allday-badge">tutto il giorno</div>
          <div class="event-title">${escapeHtml(event.title)}</div>
        </div>
      </div>`;
  });

  // Timed events con timeline
  timed.forEach((event, idx) => {
    const current = isEventCurrent(event);
    const past = isEventPast(event);
    const hasMeet = !!event.meetLink;
    const classes = [
      'event-item',
      current ? 'current' : '',
      past ? 'past' : '',
      hasMeet ? 'has-meet' : ''
    ].filter(Boolean).join(' ');

    const timeStr = event.start ? formatTime(event.start) : '';
    const endStr  = event.end   ? formatTime(event.end) : '';
    const duration = timeStr && endStr ? `${timeStr}–${endStr}` : timeStr;
    const accountLabel = event.accountEmail ? ' · ' + escapeHtml(event.accountEmail) : '';
    const isLast = idx === timed.length - 1;

    html += `
      <div class="${classes}">
        <div class="event-time-col">
          <div class="event-time">${formatTime(event.start)}</div>
        </div>
        <div class="event-dot-col">
          <div class="event-dot"></div>
          ${!isLast ? '<div class="event-line"></div>' : ''}
        </div>
        <div class="event-content">
          <div class="event-title">${escapeHtml(event.title)}</div>
          <div class="event-meta">${duration}${event.location ? ' · ' + escapeHtml(event.location) : ''}${accountLabel}</div>
          ${hasMeet ? `
            <a class="event-meet-link" href="${escapeAttr(event.meetLink)}" target="_blank" onclick="event.stopPropagation()">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                <path d="M15 10l5-3v10l-5-3V10z"/><rect x="3" y="7" width="12" height="10" rx="2"/>
              </svg>
              Entra nella call
            </a>` : ''}
        </div>
      </div>`;
  });

  list.innerHTML = html;
}

function openMeet(url) {
  browser.tabs.create({ url });
  window.close();
}
window.openMeet = openMeet;

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(str) {
  return String(str || '').replace(/'/g, '&#39;').replace(/"/g, '&quot;');
}

function renderAccounts(accounts) {
  const container = $('connected-accounts');

  if (!accounts || !accounts.length) {
    container.innerHTML = '<p class="accounts-empty">Nessun account collegato.</p>';
    return;
  }

  container.innerHTML = accounts.map(acc => `
    <div class="account-item">
      <div class="account-info">
        <div class="account-name">${escapeHtml(acc.name || acc.email || 'Account Google')}</div>
        <div class="account-email">${escapeHtml(acc.email || '')}</div>
      </div>
      <button class="account-remove" data-account-id="${escapeAttr(acc.id)}" title="Rimuovi account">Rimuovi</button>
    </div>
  `).join('');

  container.querySelectorAll('.account-remove').forEach(btn => {
    btn.addEventListener('click', async () => {
      const accountId = btn.getAttribute('data-account-id');
      if (!accountId) return;
      if (!confirm('Rimuovere questo account Google?')) return;

      await browser.runtime.sendMessage({ type: 'REMOVE_ACCOUNT', accountId });
      const accountsUpdated = await browser.runtime.sendMessage({ type: 'GET_ACCOUNTS' });
      renderAccounts(accountsUpdated);

      const status = await browser.runtime.sendMessage({ type: 'CHECK_LOGIN' });
      if (status.logged_in) {
        showView('events');
        await loadEvents(true);
      } else {
        showView('login');
      }
    });
  });
}

// ─── Load & refresh ───────────────────────────────────────────────────────────

async function loadEvents(force = false) {
  $('loading').classList.remove('hidden');
  $('no-events').classList.add('hidden');

  try {
    let events;
    if (force) {
      events = await browser.runtime.sendMessage({ type: 'GET_EVENTS' });
    } else {
      const cached = await browser.runtime.sendMessage({ type: 'GET_CACHED_EVENTS' });
      events = cached.events_cache;

      // Aggiorna footer
      if (cached.events_updated) {
        const d = new Date(cached.events_updated);
        $('updated-at').textContent = 'Aggiornato alle ' + formatTime(d.toISOString());
        $('footer-bar').classList.remove('hidden');
      }

      // Se cache assente o vecchia (> 10 min), refresh silenzioso
      if (!events || !cached.events_updated || Date.now() - cached.events_updated > 10 * 60 * 1000) {
        events = await browser.runtime.sendMessage({ type: 'GET_EVENTS' });
      }
    }

    if (events) {
      renderUpcomingMeet(events);
      renderEvents(events);

      const d = new Date();
      $('updated-at').textContent = 'Aggiornato alle ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
      $('footer-bar').classList.remove('hidden');
    }
  } catch (e) {
    console.error('Errore caricamento eventi:', e);
  } finally {
    $('loading').classList.add('hidden');
  }
}

// ─── Settings ─────────────────────────────────────────────────────────────────

async function openSettings(showLogout = false) {
  // Mostra redirect URI
  const redirectUri = browser.identity.getRedirectURL();
  $('redirect-uri-display').textContent = redirectUri;

  // Pre-popola se già configurato
  const config = await browser.runtime.sendMessage({ type: 'GET_CONFIG' });
  if (config) {
    const notifications = config.notifications || {};
    $('notify-lead-input').value = clampInt(notifications.lead_minutes, 1, 120, 10);
    $('notify-count-input').value = clampInt(notifications.count, 1, 20, 2);
    $('notify-interval-input').value = clampInt(notifications.interval_minutes, 1, 60, 5);
  } else {
    $('notify-lead-input').value = 10;
    $('notify-count-input').value = 2;
    $('notify-interval-input').value = 5;
  }

  const accounts = await browser.runtime.sendMessage({ type: 'GET_ACCOUNTS' });
  renderAccounts(accounts);

  $('logout-section').classList.toggle('hidden', !showLogout);
  $('settings-msg').classList.add('hidden');
  document.querySelectorAll('.debug-only').forEach(el => {
    el.classList.toggle('hidden', !DEBUG_MODE);
  });
  showView('settings');
}

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  renderHeader();

  const status = await browser.runtime.sendMessage({ type: 'CHECK_LOGIN' });
  const config = await browser.runtime.sendMessage({ type: 'GET_CONFIG' });

  if (!status.logged_in) {
    if (!config) {
      $('config-note-login').textContent = '⚠ Configura prima le notifiche (⚙)';
    }
    showView('login');
    return;
  }

  showView('events');
  await loadEvents(false);
}

// ─── Event listeners ──────────────────────────────────────────────────────────

$('login-btn').addEventListener('click', async () => {
  const config = await browser.runtime.sendMessage({ type: 'GET_CONFIG' });
  if (!config) {
    openSettings(false);
    return;
  }
  $('login-btn').disabled = true;
  $('login-btn').textContent = 'Accesso in corso...';
  try {
    await browser.runtime.sendMessage({ type: 'LOGIN' });
    showView('events');
    await loadEvents(true);
  } catch (e) {
    // Il popup si chiude quando si apre la finestra OAuth — il canale si interrompe,
    // ma il background worker continua e completa il login. Non è un errore.
    const msg = e?.message || '';
    if (msg.includes('channel') || msg.includes('closed') || msg.includes('disconnect')) {
      return;
    }
    alert('Errore login: ' + msg);
    $('login-btn').disabled = false;
    $('login-btn').innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style="flex-shrink:0">
        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
      </svg>
      Accedi con Google`;
  }
});

$('refresh-btn').addEventListener('click', async () => {
  $('refresh-btn').style.opacity = '0.4';
  await loadEvents(true);
  $('refresh-btn').style.opacity = '';
});

$('settings-btn').addEventListener('click', async () => {
  const status = await browser.runtime.sendMessage({ type: 'CHECK_LOGIN' });
  openSettings(status.logged_in);
});

$('back-btn').addEventListener('click', async () => {
  const status = await browser.runtime.sendMessage({ type: 'CHECK_LOGIN' });
  if (status.logged_in) {
    showView('events');
  } else {
    showView('login');
  }
});

$('copy-uri-btn').addEventListener('click', () => {
  const uri = $('redirect-uri-display').textContent;
  navigator.clipboard.writeText(uri).then(() => {
    $('copy-uri-btn').title = 'Copiato!';
    setTimeout(() => { $('copy-uri-btn').title = 'Copia'; }, 1500);
  });
});

$('save-config-btn').addEventListener('click', async () => {
  const leadMinutes = clampInt($('notify-lead-input').value, 1, 120, 10);
  const notifyCount = clampInt($('notify-count-input').value, 1, 20, 2);
  const intervalMinutes = clampInt($('notify-interval-input').value, 1, 60, 5);
  const msg = $('settings-msg');

  await browser.runtime.sendMessage({
    type: 'SAVE_CONFIG',
    config: {
      notifications: {
        lead_minutes: leadMinutes,
        count: notifyCount,
        interval_minutes: intervalMinutes
      }
    }
  });

  msg.textContent = 'Configurazione salvata. Ora puoi accedere.';
  msg.className = 'msg success';
  msg.classList.remove('hidden');

  setTimeout(async () => {
    const status = await browser.runtime.sendMessage({ type: 'CHECK_LOGIN' });
    if (!status.logged_in) showView('login');
  }, 1200);
});

$('logout-btn').addEventListener('click', async () => {
  if (confirm('Disconnettere l\'account Google?')) {
    await browser.runtime.sendMessage({ type: 'LOGOUT' });
    showView('login');
  }
});

$('add-account-btn').addEventListener('click', async () => {
  const msg = $('settings-msg');
  msg.classList.add('hidden');

  try {
    await browser.runtime.sendMessage({ type: 'LOGIN' });
    const accounts = await browser.runtime.sendMessage({ type: 'GET_ACCOUNTS' });
    renderAccounts(accounts);
    msg.textContent = 'Account collegato con successo.';
    msg.className = 'msg success';
    msg.classList.remove('hidden');
    await loadEvents(true);
  } catch (e) {
    msg.textContent = 'Errore collegamento account: ' + e.message;
    msg.className = 'msg error';
    msg.classList.remove('hidden');
  }
});

$('test-notify-btn').addEventListener('click', async () => {
  if (!DEBUG_MODE) return;
  const msg = $('settings-msg');
  msg.classList.add('hidden');

  try {
    await browser.runtime.sendMessage({ type: 'TEST_NOTIFICATION' });
    const result = await browser.runtime.sendMessage({ type: 'FORCE_CHECK_MEETINGS' });
    const debug = await browser.runtime.sendMessage({ type: 'GET_DEBUG_STATUS' });
    const status = debug.lastNotificationError
      ? `Errore creazione notifica: ${debug.lastNotificationError}`
      : `Notifica creata (${debug.lastNotificationCreatedId || 'ID sconosciuto'}).`;
    msg.textContent = `${status} Meet imminenti rilevati: ${result.upcomingCount || 0}.`;
    msg.className = 'msg success';
    msg.classList.remove('hidden');
  } catch (e) {
    msg.textContent = 'Errore test notifica: ' + e.message;
    msg.className = 'msg error';
    msg.classList.remove('hidden');
  }
});

$('open-last-target-btn').addEventListener('click', async () => {
  if (!DEBUG_MODE) return;
  const msg = $('settings-msg');
  msg.classList.add('hidden');

  try {
    const out = await browser.runtime.sendMessage({ type: 'DEBUG_OPEN_LAST_TARGET' });
    if (!out?.ok) {
      msg.textContent = 'Nessun target notifica disponibile da aprire.';
      msg.className = 'msg error';
      msg.classList.remove('hidden');
      return;
    }
    msg.textContent = 'Aperto target notifica: ' + out.url;
    msg.className = 'msg success';
    msg.classList.remove('hidden');
  } catch (e) {
    msg.textContent = 'Errore apertura target: ' + e.message;
    msg.className = 'msg error';
    msg.classList.remove('hidden');
  }
});

// Avvio
init();
