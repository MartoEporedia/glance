# Cal+Meet for Zen

Estensione Firefox/Zen Browser che porta Google Calendar nella toolbar:
- **Anteprima del giorno** cliccando sull'icona
- **Notifiche automatiche** 2 minuti prima di ogni Google Meet
- **Badge** sul'icona con il conteggio dei Meet imminenti (< 15 min)
- **Join diretto** dal popup o dalla notifica di sistema

---

## Installazione

### 1. Configura Google Cloud Console

1. Vai su [console.cloud.google.com](https://console.cloud.google.com)
2. Crea un nuovo progetto (es. `CalMeet Zen`)
3. **API & Services → Library** → cerca e abilita **Google Calendar API**
4. **API & Services → Credentials → Create Credentials → OAuth client ID**
   - Application type: **Web application**
   - Nome: `CalMeet Zen Extension`
   - **Authorized redirect URIs**: aggiungi esattamente l'URI mostrato nelle impostazioni dell'estensione
     (in Zen/Firefox tipicamente `https://<hash>.extensions.allizom.org/`)
5. Assicurati che il **Client ID** usato in Google Cloud coincida con quello integrato nell'estensione.

> ⚠️ In fase di sviluppo/test, aggiungi il tuo account Google in
> **OAuth consent screen → Test users**

### 2. Installa l'estensione in Zen/Firefox

**Modalità sviluppatore (temporanea):**

```
about:debugging → This Firefox → Load Temporary Add-on
```
Seleziona il file `manifest.json` nella cartella dell'estensione.

**Modalità permanente (firmata):**

```bash
# Installa web-ext
npm install -g web-ext

# Nella cartella dell'estensione
web-ext build         # crea lo zip
web-ext sign          # richiede API key Mozilla (addons.mozilla.org)
```

### 3. Prima configurazione

1. Clicca sull'icona ⚙ nell'estensione
2. Copia il **Redirect URI** mostrato e aggiungilo su Google Cloud Console senza modificarlo
3. Configura le notifiche e salva
4. Clicca **Accedi con Google**
5. Autorizza l'accesso al Calendar (read-only)

## Note di pubblicazione

- Il repository non deve contenere export di credenziali Google o file `client_secret*.json`.
- La configurazione pubblica usa **PKCE** e non richiede `Client Secret` nell'estensione.

---

## Struttura

```
gcal-zen-extension/
├── manifest.json
├── icons/
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
├── background/
│   └── worker.js        # OAuth, polling Calendar, allarmi
└── popup/
    ├── popup.html
    ├── popup.css
    └── popup.js
```

## Permessi richiesti

| Permesso | Motivo |
|---|---|
| `identity` | OAuth flow con Google |
| `alarms` | Polling periodico Calendar (ogni 5 min) |
| `notifications` | Notifiche Meet imminente |
| `storage` | Cache eventi e token OAuth |
| `https://www.googleapis.com/*` | Google Calendar API |

## Privacy

Nessun dato viene inviato a server terzi oltre alle chiamate necessarie verso Google OAuth e Google Calendar API.

In `browser.storage.local` vengono salvati solo questi dati:

- configurazione locale notifiche e metadati OAuth minimi
- token OAuth e metadati di scadenza
- lista account collegati
- cache degli eventi del giorno
- preferenze notifiche
