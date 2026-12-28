# Video delle figure

Gestione master admin: Home → Video Gallery → Video figure. Il catalogo mostra numero, nome e immagine originali; ricerca per numero o nome. La scheda «Aggiungi video alle figure» mostra quelle ancora senza video; «Video caricati» mostra quelle completate. Caricamento MP4, sostituzione e rimozione riusano il servizio video verificato, senza copertine. Per i video delle figure e dei quiz il limite è 512 MB e 60 minuti. Gli spezzoni dell’archivio e le lezioni protette dell’aula mantengono i propri limiti.

## Lezioni in parti e argomenti

Da Video Gallery, da una domanda o da QuizBank allega un MP4. L’editor propone parti da circa quattro minuti per i video oltre 4 minuti. L’indice diventa obbligatorio solo oltre 10 minuti. Un filmato breve può rimanere intero anche se supera 128 MB. Le lezioni oltre 10 minuti o 128 MB conservano il file originale. Per modificare un video già caricato usa «Parti e argomenti» o «Modifica indice».

### Tag automatici

- Il nome del cartello o della domanda rimane il titolo. I capitoli presenti nel file hanno la precedenza e non attivano l’analisi vocale.
- Per un video senza indice di almeno 10 secondi, attiva una volta «Tag automatici» sul dispositivo di caricamento. Serve un browser con WebCodecs e supporto della traccia audio. Il riconoscimento del parlato in bangla usa un vocabolario bilingue di argomenti della patente. Propone tag modificabili solo se trova almeno due argomenti separati. Controlla i punti prima di caricare. Usa «Annulla proposta» per ripristinare la bozza, «Salta» per saltare questa analisi e «Disattiva» per i caricamenti successivi.
- Audio e trascrizione restano sul dispositivo. Il browser scarica solo gli strumenti di analisi dallo stesso sito, al primo uso circa 69 MB. I file versionati del modello hanno cache HTTP di un anno. L’analisi usa un solo processo in background con finestre di 15 secondi e non parte per gli studenti. Si interrompe cambiando file, chiudendo la finestra o dopo 150 secondi senza avanzamento. In caso di errore si può proseguire con le parti proposte o modificare l’indice manualmente.
- Con sottotitoli SRT o VTT l’editor cerca gli stessi argomenti anche in italiano. Conserva i tag già presenti e permette di selezionare singole frasi.

- Il caricamento cerca la tabella dei capitoli `moov/udta/chpl` nell'MP4 scelto. Legge solo le intestazioni e i titoli sul dispositivo e propone i confini più vicini ai cambi di capitolo. Se manca una tabella supportata, la proposta iniziale distribuisce le parti in modo uniforme, circa una ogni quattro minuti. Per rispettare le pause del discorso sposta gli inizi o usa «Taglia qui». Sono ammessi fino a 24 intervalli contigui da almeno 5 secondi, senza creare altri MP4.
- «Importa indice» accetta un file JSON fino a 128 KB. Un elenco `chapters` usa `start`, `end` facoltativo e `title`. Per conservare una suddivisione editoriale si possono invece fornire `duration`, `title`, `parts` e `topics` con punti `start` e titoli `label`. I tempi sono espressi in secondi con precisione al millisecondo. Un errore di importazione conserva la bozza. Si può annullare una singola importazione.
- In «Argomenti nel video» incolla un orario e un titolo per riga, per esempio `1:10 Curva a destra`. Puoi anche scegliere frasi dai sottotitoli SRT o VTT fino a 2 MB. Solo i punti presenti nella bozza al salvataggio entrano nell’indice. Il file dei sottotitoli resta sul dispositivo. Massimo 64 punti e 9.600 byte per l’indice.
- «Solo argomenti» mantiene un’unica lezione con punti cliccabili. Nel lettore, l’occhio in basso a destra apre l’indice sopra il video sfocato. Video e audio continuano durante la consultazione. Se il video era in pausa, resta fermo. L’occhio barrato o il tasto Esc chiudono l’indice senza cambiare la riproduzione. Un tocco su un tag avvia invece il punto scelto. Il pannello scorre anche con un indice lungo e mostra la ricerca da sei argomenti in poi. I controlli sottostanti rimangono inattivi mentre l’indice è aperto. Su browser privi di finestre modali native resta disponibile l’elenco sotto il lettore.
- L’indice in `current.json` viaggia insieme ai dati già letti dal lettore. Il salvataggio di un indice aggiornato richiede la stessa revisione e lo stesso ruolo master del caricamento. Un cambio di posizione può richiedere dati del filmato. Non genera una nuova richiesta dell’indice. Se il modulo del lettore manca si può guardare il video intero.
- La visione è locale al dispositivo e all’account. Una parte è vista dal 90% di copertura effettiva. Cambiare i titoli o i tag conserva il progresso. Sostituire il filmato o spostare i confini riparte con un nuovo progresso. I permessi di Magic Reels e la gestione degli spezzoni dell’archivio restano invariati.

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
