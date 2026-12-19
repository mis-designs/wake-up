# Video delle figure

Gestione master admin: Home → Video Gallery → Video figure. Il catalogo mostra numero, nome e immagine originali; ricerca per numero o nome. La scheda «Aggiungi video alle figure» mostra quelle ancora senza video; «Video caricati» mostra quelle completate. Caricamento MP4, sostituzione e rimozione riusano il servizio video verificato, senza copertine. Restano i limiti esistenti: 128 MB e 10 minuti.

Archivio comune R2: `magicbook-assets/xyz3d/figure-v1/figN/`. `current.json` contiene figura, numero, nome e percorso del video attuale. Il file MP4 ha una revisione distinta; una sostituzione verificata rimuove il precedente. Questi video non modificano quelli associati alle domande, conservati in `xyz3d/quiz-v1/`.

Magic Book e Quiz Bank condividono il backend Magic; All Books risolve lo stesso ID `fv_N` e lo stesso archivio. La gestione resta master-only; la riproduzione cliente autenticata è descritta sotto.

Catalogo portabile: `lib/figure-video-catalog.json`, derivato dai nomi e ID già verificati in `figure-catalog.mjs`; la copia All Books deve essere identica. Non modificare numeri o associazioni partendo dal testo di un quiz. Nessuna migrazione dei video esistenti.

La lista delle figure viene richiesta solo aprendo Video figure o aggiornando dopo una modifica: una lista paginata del prefisso figure e letture dei soli current.json esistenti, con concorrenza 8, timeout 25 secondi, cache 60 secondi e nessun polling. Gli errori non vengono convertiti in una lista vuota. Le immagini sono caricate in modo lazy tramite il resolver R2 esistente. I cambiamenti da altre istanze diventano visibili al più entro la scadenza della cache.

## Spezzoni dall’archivio

Solo il Master Admin può scegliere **Video Gallery → Video figure → Carica video** o **Gestisci**. Con **Scegli dall’archivio** può selezionare un originale, regolare inizio e fine con i cursori o **Usa posizione**, decidere se mantenere l’audio e premere **Prova spezzone**. **Salva per gli studenti** registra il collegamento alla versione del filmato e l’intervallo scelto, fino a 10 minuti. Per cambiare la selezione si usa **Modifica spezzone**. Scollegare lo spezzone lascia il file originale in archivio.

Per una figura collegata, Magic Book, Quiz Bank e AllBooks ricevono un identificativo dello spezzone e la durata. Il server verifica l’accesso e produce solo l’intervallo salvato al momento della riproduzione. Se cambia la sorgente, occorre confermare una nuova selezione. Il lettore non passa automaticamente all’originale. Le tre applicazioni devono supportare questa modalità prima di associare gli spezzoni in produzione.

## Riproduzione cliente dei file diretti (2026-11-16)
Il lettore delle figure propone Play solo dopo una verifica positiva del video. La lettura richiede accesso valido; restituisce solo URL temporaneo e metadati di riproduzione, senza percorsi R2 o controlli amministrativi. Mutazioni e galleria rimangono master-only. Una richiesta per apertura, cache in memoria 60 secondi per account/figura (massimo 64), timeout 20 secondi, annullamento alla chiusura, nessun polling. Play apre il lettore verticale con nome della figura; X e Indietro fermano il video e ripristinano il contesto.

Master admin (2026-11-16): il ruolo non ha una scadenza separata di otto ore. Il rinnovo autenticato conserva la qualifica; logout, rimozione dell'admin o rotazione della chiave restano efficaci. Le vecchie attestazioni firmate e con revisione valida migrano al rinnovo. La scadenza e la verifica dei token di accesso rimangono gestite dal sistema di sessione esistente.


## Figure video chapters — 2026-11-17
Source: explicit owner request; authoritative All Books quizBookCompiled26Sections.json, chapters01–25 excluding Mix. lib/figure-video-chapters.json contains only figure-to-chapter associations and titles, identically copied to both products. All410 existing figure IDs are covered;17 figures belong to multiple chapters. A figure has one shared video and appears under each associated chapter. Chapter totals count distinct figures; overall total remains410, not the sum of chapter totals. No image remapping, video migration or upload-format changes.
The existing video-gallery.js/css chapter rail and details disclosure own filtering. All25 chapter choices, search clear, uploaded/missing modes, no-figure/no-results states, and selected heading are local after the existing gallery request. Zero extra requests for chapter changes or search; cache60s, abort on close, explicit refresh and master-only authorization remain unchanged. Session-only modal state is intentionally not persisted in URLs.

Master admin: the Vercel runtime reads the case-sensitive environment variable `master_admin`; it must be assigned to Production in the All Books project. A new deployment is required after adding/changing it. The existing SESSION_SECRET and real admin login remain required. No secret is embedded in browser assets or copied between projects.
