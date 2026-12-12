# Revisione della teoria di Magic Book

## Cosa vede lo studente

In All Quiz il pulsante **Teoria** apre una spiegazione dell’argomento in italiano e bangla, con un riferimento consultabile. Quando la scheda contiene esempi d’esame, il pulsante si chiama **Dal listato**. Ogni esempio riporta il numero della domanda ministeriale e apre il PDF alla pagina corrispondente. Una spiegazione sul perché una singola risposta è falsa resta legata alla sua domanda.

| Contenuto controllato | Esito |
|---|---|
| 656 argomenti All Quiz | 155 nuove schede, 5 note illustrate già presenti collegate al relativo articolo, 496 argomenti con esempi verificati |
| Capitoli dei segnali | Scheda bilingue per tutti i 38 argomenti di pericolo, 39 di divieto, 29 di obbligo e 14 di precedenza |
| Primo capitolo | 22 schede dedicate su 50 argomenti, comprese le tre figure sulle carreggiate e le definizioni di strada, corsia, carreggiata, banchina e marciapiede |
| Schede in comune con l’Aula | In 132 delle 146 lezioni collegate, il lettore e l’Aula aprono il brano italiano del manuale con il bangla. In Aula le pagine illustrate si aprono dalla lezione. |
| Esempi ministeriali | 974 riferimenti. Controllati numero, pagina, testo italiano e risposta vera con una seconda lettura indipendente del PDF |

## Tre correzioni che cambiano la lettura

- **Strada e carreggiata.** La prima comprende l’intera area ad uso pubblico destinata alla circolazione. La seconda è la parte per lo scorrimento dei veicoli. Ora le due schede mantengono definizioni distinte anche quando usano la medesima illustrazione. [Codice della strada, art. 2](https://aci.gov.it/codice-della-strada/art-2/) e [art. 3](https://aci.gov.it/codice-della-strada/art-3/).
- **Strada deformata, dosso e cunetta.** La scheda Strada deformata indica che il tratto dissestato inizia di norma 150 metri dopo il segnale. Le schede distinguono il fondo sconnesso, il profilo convesso che limita la visuale e il profilo concavo. Per il sorpasso rimandano alle condizioni previste dal Codice. [Regolamento, art. 85](https://rivistagiuridica.aci.it/fileadmin/Documenti/regolamento_codice_della_strada.pdf#page=65) e [Codice della strada, art. 148](https://aci.gov.it/codice-della-strada/art-148/).
- **Validità della patente B ordinaria.** Il manuale del 2008 riporta un rinnovo triennale dopo i 70 anni. La nuova scheda distingue il periodo dai 70 ai 79 anni da quello dagli 80 anni compiuti, quando il rinnovo ordinario è biennale. [Ministero dei Trasporti, rinnovo patente](https://mit.gov.it/rinnovo-patente).

## Fonti e limiti del confronto

Il PDF consegnato è il *Manuale di teoria per le patenti A1, A e B* di V. Platia e R. Mastri, edizione 2008, 128 pagine. La sua impronta SHA-256 coincide con quella dell’esemplare già indicizzato per l’Aula. La pagina stampata 1 corrisponde alla pagina 4 del PDF. Le tre figure sulla strada a quattro corsie, sei corsie e tre carreggiate sono state confrontate visivamente con quelle delle pagine PDF 431, 429 e 343 del listato A/B.

Per i 132 brani è stata verificata la corrispondenza fra tutto il testo italiano e le pagine citate. «Strada deformata» comincia a pagina stampata 3 e termina a pagina 4. Per il limite di massa per asse, il libro raffigura 6,5 t mentre il quiz usa 2,5 t. La scheda del quiz mantiene la spiegazione riferita alla sua figura.

Il confronto automatico con il listato italiano di conseguimento A/B del settembre 2026 ha esaminato le 7.139 domande locali. Per 6.488 il testo ha trovato una sola corrispondenza con lo stesso verdetto. Per 460 il testo ricorre più volte nel listato. Per 191 il confronto testuale non ha trovato una corrispondenza esatta. Questi ultimi due gruppi richiedono un confronto individuale prima di modificare domande, figure o risposte. Il confronto tollera differenze di maiuscole, spazi, apostrofi tipografici e punto finale. [Portale dell’automobilista, listati per patente](https://ilportaledellautomobilista.it/web/portale-automobilista/listati-quiz-patenti).

Le spiegazioni in bangla sono materiale didattico di Magic Book. Il riscontro ministeriale riguarda il testo italiano e il verdetto. Restano da revisionare riga per riga le lezioni storiche dell’Aula al di fuori delle 146 aggiornate. Le 496 sezioni con esempi sono utilizzabili per lo studio del listato e non sono conteggiate come nuove lezioni editoriali.

Per ripetere il controllo dei riferimenti, lo script di verifica accetta il PDF ministeriale come unico argomento. L’impronta SHA-256 del listato utilizzato è `fc52aaabda2256eaa711b30a85505316c9f563a9d632d210fa8e0c9aa84bf239`.

```text
python scripts/verify-study-theory-pdf.py "percorso-del-listato.pdf"
```
