# Glance Roadmap

Roadmap operativa per portare Glance da prototipo locale a estensione pubblicabile e open source.

## Priorita

Ordine consigliato:

1. Stabilizzazione tecnica e affidabilita background
2. Rifacimento OAuth per una release pubblica
3. Selezione calendari e regole notifiche avanzate
4. Miglioramenti UX del popup e pagina opzioni
5. Test, documentazione e preparazione repository OSS

## Milestone 0 - Stabilizzazione tecnica

Obiettivo: rendere il comportamento affidabile su Zen/Firefox prima di aggiungere nuova superficie funzionale.

### 0.1 Background e allarmi affidabili

- Task: verificare in modo persistente gli heartbeat del background worker e degli `alarms`
- Task: salvare uno stato minimo di diagnostica locale con ultimo ciclo eseguito, ultimo refresh eventi e ultimo errore
- Task: introdurre fallback espliciti quando il worker non ha cache eventi aggiornata
- Stima: media
- Rischio: alto
- Done when: le notifiche automatiche non dipendono dall'apertura del popup

### 0.2 Gestione errori utente

- Task: classificare errori OAuth, permessi notifiche, token scaduti, account rimossi, redirect URI errato
- Task: mostrare messaggi chiari e azionabili nel popup
- Task: aggiungere stato "degradata" quando le notifiche desktop non sono disponibili
- Stima: media
- Rischio: medio
- Done when: gli errori principali sono distinguibili senza usare console o inspector

### 0.3 Debug mode separata

- Task: spostare i controlli di debug dietro una modalita sviluppatore
- Task: nascondere i pulsanti di test nella UI normale
- Task: documentare come attivare la modalita debug
- Stima: bassa
- Rischio: basso
- Done when: la release utente non espone tooling interno non necessario

## Milestone 1 - Sicurezza e pubblicazione

Obiettivo: eliminare i blocchi strutturali che oggi impediscono una release pubblica sicura.

### 1.1 Rifacimento OAuth

- Task: rimuovere la dipendenza da `client_secret` lato estensione
- Task: valutare flusso OAuth pubblico con PKCE oppure backend minimo dedicato
- Task: migrare storage token e refresh flow sul nuovo modello
- Stima: alta
- Rischio: alto
- Done when: il repository puo essere pubblico senza esporre segreti riutilizzabili

### 1.2 Hardening privacy

- Task: minimizzare i dati salvati in `storage.local`
- Task: introdurre pulizia periodica di cache e diagnostica
- Task: documentare esattamente cosa viene memorizzato e perche
- Stima: media
- Rischio: medio
- Done when: esiste una privacy note precisa e lo storage contiene solo dati strettamente necessari

## Milestone 2 - Core prodotto

Obiettivo: aumentare il valore reale dell'estensione per utenti con calendari multipli e flussi piu vari.

### 2.1 Selezione calendari

- Task: leggere la lista calendari disponibile per ogni account
- Task: consentire selezione multipla dei calendari monitorati
- Task: distinguere chiaramente account e calendario di origine negli eventi
- Task: usare i calendari selezionati invece del solo `primary`
- Stima: media
- Rischio: medio
- Done when: l'utente decide esattamente quali calendari entrano in agenda e notifiche

### 2.2 Regole notifiche avanzate

- Task: supportare modalita `solo Meet` e `tutti gli eventi con link`
- Task: supportare giorni lavorativi soltanto
- Task: supportare fascia silenziosa configurabile
- Task: supportare snooze rapido su notifica o popup
- Task: deduplicare notifiche multi-account e multi-calendario in modo robusto
- Stima: alta
- Rischio: medio
- Done when: il sistema notifiche e abbastanza flessibile per uso quotidiano reale

### 2.3 Azioni rapide nel popup

- Task: aggiungere `Join prossimo Meet`
- Task: aggiungere `Apri evento`
- Task: aggiungere `Apri Calendar`
- Task: permettere di segnare un account predefinito
- Stima: media
- Rischio: basso
- Done when: dal popup si copre il flusso rapido piu comune senza aprire sempre Google Calendar

## Milestone 3 - UX e configurazione

Obiettivo: separare il consumo rapido dal setup avanzato.

### 3.1 Agenda migliorata

- Task: mostrare oggi + prossimi 3 giorni
- Task: evidenziare evento corrente e prossimo evento con call to action
- Task: migliorare il grouping per account e calendario
- Task: introdurre filtri minimi nel popup
- Stima: media
- Rischio: basso
- Done when: il popup e utile anche come mini agenda, non solo come launcher Meet

### 3.2 Pagina opzioni dedicata

- Task: spostare setup OAuth, account, calendari e regole notifiche in una vera options page
- Task: alleggerire il popup lasciando solo vista agenda e azioni rapide
- Task: aggiungere pagina troubleshooting con stato runtime e diagnostica di base
- Stima: media
- Rischio: medio
- Done when: popup e configurazione sono separati con responsabilita chiare

## Milestone 4 - Qualita e OSS readiness

Obiettivo: rendere il progetto mantenibile e presentabile all'esterno.

### 4.1 Test automatici

- Task: test per parsing eventi e link Meet
- Task: test per scheduling notifiche e deduplica
- Task: test per merge multi-account
- Task: test per selezione calendari e fallback cache/stale refresh
- Stima: media
- Rischio: medio
- Done when: le regressioni critiche si intercettano prima del test manuale

### 4.2 Documentazione

- Task: aggiornare README con architettura, troubleshooting e limiti Firefox/Zen
- Task: documentare modello dati in storage e flussi OAuth
- Task: aggiungere screenshot e flussi utente principali
- Stima: bassa
- Rischio: basso
- Done when: un contributor esterno puo capire setup e struttura senza reverse engineering del codice

### 4.3 Repository hygiene

- Task: aggiungere licenza
- Task: aggiungere CONTRIBUTING.md
- Task: aggiungere issue templates e changelog iniziale
- Task: preparare note per AMO / store listing e privacy policy
- Stima: bassa
- Rischio: basso
- Done when: il repository e pronto a essere condiviso pubblicamente

## Backlog ordinato

Ordine di implementazione consigliato per i prossimi sprint:

1. Background heartbeat + error handling utente
2. Debug mode separata dalla UI pubblica
3. Rifacimento OAuth per release pubblica
4. Selezione calendari multi-account
5. Regole notifiche avanzate
6. Azioni rapide nel popup
7. Agenda estesa a 3 giorni
8. Pagina opzioni dedicata
9. Test automatici core
10. Documentazione e packaging OSS

## Stima sintetica

- Bassa: 0.5 - 1 giorno
- Media: 1 - 3 giorni
- Alta: 3 - 7 giorni

## Primo sprint consigliato

Se l'obiettivo e preparare il progetto a diventare pubblico senza rallentare troppo il prodotto, il primo sprint dovrebbe essere:

1. Rendere affidabile il background con diagnostica minima persistente
2. Introdurre error handling utente chiaro
3. Separare debug mode dalla UI normale
4. Preparare il refactoring OAuth definendo la strategia PKCE o backend