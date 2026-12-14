// Public addresses describe destinations. Private filters live on a history entry.
// This module is shared by the browser, the installed viewer and routing tests.
(function (root) {
  'use strict';
  const base = root?.location.origin || 'https://tmmmagic.eu';
  const url = path => new URL(path,base);
  const number = /^\d{1,3}$/;
  const pad = n => String(Number(n)).padStart(2,'0');
  // Chapter rows in the deployed All Quiz catalogue. Preserve their order and
  // public names across upgrades. tests/public-paths.test.mjs checks every ID.
  const chapters = [
    "carreggiata-doppio-senso strada-sei-corsie strada-tre-carreggiate attraversamento-pedonale strade-extraurbane-principali isola-traffico intersezione-livelli-sfalsati intersezione-raso zona-traffico-limitato passaggio-livello aree-pedonali strada-definizione autostrada carreggiata parti-carreggiata corsia corsia-accelerazione corsia-decelerazione banchina marciapiede salvagente passo-carrabile ciclomotori tricicli-motore quadricicli macchine-agricole caravan autocaravan-camper strisce-pannelli-retroriflettenti motocicli autoveicoli autovetture rimorchi traffico-intenso file-veicoli centro-abitato segnaletica-stradale gare-velocita inquinamento-strade comportamento-conducente attenzion-conducente prudenza-conducente persone-anziane conducente-precedenze vicinanza-pedonale bambini-semaforo piazzole taxi-conducente ciclisti-pedoni gravidanza-carrozzine",
    "strada-dissestata dosso cunetta curva-pericolosa-destra curva-pericolosa-sinistra doppia-curva-destra doppia-curva-sinistra passaggio-livello-barriere ferrovia-senza-barriere croce-sant-andrea doppia-croce-sant-andrea pannelli-passaggio-livello attraversamento-tram attraversamento-pedoni attraversamento-ciclabile discesa-pericolosa salita-ripida restringimento-carreggiata restringimento-sinistra restringimento-destra ponte-mobile strada-sdrucciolevole attenzione-bambini animali-domestici animali-selvatici doppio-senso-circolazione banchina-portuale pietrisco caduta-massi-sinistra caduta-massi-destra semaforo-verticale aeroplani raffiche-vento pericolo-incendio circolazione-rotatoria pericolo-generico banchina-cedevole semaforo-orizzontale",
    "divieto-transito senso-vietato divieto-sorpasso obbligo-distanza limite-80 divieto-clacson divieto-sorpasso-camion veicoli-trazione-animale divieto-transito-pedoni transito-biciclette divieto-transito-motocicli veicoli-braccia divieto-transito-autoveicoli divieto-transito-autobus transito-mezzi-pesanti mezzi-molto-pesanti transito-veicoli-rimorchio transito-macchine-agricole merci-pericolose trasporto-esplosivi veicoli-acqua divieto-veicoli-larghi transito-veicoli-alti veicoli-superiori-10metri sette-tonnellate massa-per-asse fine-prescrizione fine-prescrizione-velocita fine-divieto-sorpasso fine-divieto-sorpasso-mezzi-pesanti divieto-sosta divieto-fermata segnale-parcheggio preannuncio-area-parcheggio segnale-passo-carrabile divieto-sosta-contrassegno-persone-invalide regolazione-sosta divieto-sosta-temporaneo autotreni-autoarticolati",
    "preavviso-direzione-sinistra direzione-dritto direzione-sinistra direzione-destra preavviso-direzione-destra obbligo-destra-sinistra dritto-destra dritto-sinistra passaggio-sinistra passaggio-destra passaggio-destra-sinistra rotatoria limite-minimo-velocita fine-limite-minimo-velocita obbligo-catene percorso-pedonale fine-percorso-pedonale percorso-biciclette fine-percorso-biciclette pista-ciclabile-marciapiede pedoni-ciclisti fine-pista-marciapiede fine-percorso-ciclisti-pedoni animali-sella-soma fine-percorso-sella-soma alt-dogana alt-polizia alt-stazione svolta-veicoli-pesanti",
    "dare-precedenza segnale-stop preavviso-precedenza preavviso-stop incrocio-precedenza-destra sensi-unici-alternati fine-diritto-precedenza incrocio-con-precedenza intersezione-t-destra intersezione-t-sinistra confluenza-destra confluenza-sinistra strada-diritto-precedenza diritto-precedenza-sensi-unici",
    "striscia-discontinua strisce-strada doppia-striscia-continua strisce-curve-discontinue frecce-direzionali isole-traffico striscia-continua striscia-discontinua-centrale segni-gialli-neri fermata-autobus strisce-guida corsie-arresto corsie-preselezione corsie-preselezione-strada-doppio-senso bordo-marciapiede regolamenti-segnaletica striscia-bianca-discontinua-strada-senso-unico strisce-pedonali striscia-arresto striscia-bianca-discontinua-strade-doppio-senso carreggiata-doppio-senso-circolazione striscia-bianca-continua dispositivi-strada striscia-bianca-laterale segnaletica-passaggio-livello corsia-emergenza striscia-trasversale-continua",
    "semaforo-rosso semaforo-verde semafori-corsia semaforo-giallo luce-lampeggiante luci-rosse-lampeggianti semaforo-trasporto-pubblico regole-semaforo luci-passaggio-livello semafori-corsie-reversibili semaforo-pedoni semaforo-biciclette luci-lampeggianti semafori-onda-verde agenti-traffico addetti-polizia-postale vigile-luce-rossa vigile-verde vigile-luce-gialla vigile-angolo-retto fischeitto vicinanze-passaggio-livello",
    "conferma-autostradale itinerario-internazionale strada-statale strada-comunale area-campeggio comando-polizia senso-unico-frontale senso-unico progressiva-autostradale sosta-taxi telefono-pubblico rifornimento-carburante preavviso-deviazione-temporanea preavviso-incrocio incroci-ravvicinati-urbani incrocio-circolazione-rotatoria incrocio-limitazione-traffico-autocarri incrocio-extraurbano preselezione-extraurbana preselezione-urbana ospedale diramazione-autostradale diramazione-urbana itinerario-extraurbano fine-centro-abitato inizio-area-pedonale inizio-traffico-limitato transitabilita intransitabilita inizio-strada-extraurbana limiti-generali identificazione-autostrada inizio-centro-abitato pronto-soccorso localizzazione-territoriale info-turistiche attraversamento-pedonale-non-regolato scuolabus segnale-sos strada-senza-uscita preavviso-strada-senza-uscita velocita-consigliata strada-veicoli-motore inizio-galleria presenza-ponte cartello-attraversamento-ciclabile svolta-sinistra inversione-marcia piazzola-sosta utilizzo-corsie velocita-minima-corsie corsia-autobus aumento-corsie diminuzione-corsie deviazione-autocarri cartello-autobus scambio-autobus auto-seguito impianti-scarico officina-meccanica confine-stato-ue preavviso-confine direzione-obbligatoria",
    "tornante direzione-autocarri lavori-corso barriera-normale cono-delimitazione passaggio-veicoli cantiere-mobile deviazione-mezzi-pesanti corsia-chiusa corsie-disponibili delineatori-senso-unico delineatori-margine delineatori-gallerie delineatore-montagna delinatore-curva-stretta delineatore-incrocio-t delinatore-modulare preavviso-semaforo delineatore-ostacolo",
    "pannelli-distanza pannelli-estensione fascia-oraria fascia-oraria-giorni-festivi fascia-oraria-giorni-lavorativi pannelli-limitazione inizio-prescrizione continuazione-prescrizione termine-prescrizione segni-in-rifacimento presenza-incidente attraversamento-binari sgombraneve zona-allagamento presenza-code mezzi-lavoro strada-ghiacciata strada-pioggia autocarri-rallentamento zona-rimozione segnale-corsia presenza-tornanti pulizia-strade andamento-strada pannelli-eccezione",
    "regolazione-conducente-velocita obbligo-regolazione riduzione-velocita limite-velocita-generali limiti-velocita-eta limiti-strade-extraurbane-velocita regolazione-velocita doveri-velocita norme-velocita strade-extraurbane-secondarie contrassegni-velocita moderazione-velocita diminuzione-velocita limiti-particolari velocita-incroci pericolo-velocita pallone-carreggiata macchine-parcheggiate comportamenti-passaggio-livello",
    "condizioni-sicurezza distanza-sicurezza distanza-situazioni distanza-reazione distanza-minima distrazione-conducente spazio-secondo spazio-frenatura diminuzione-aumento-frenatura spazio-arresto aumento-spazio-arresto condizioni-influenza-sicurezza sicurezza-dipendenza metri-distanza-sicurezza distanza-sicurezza-veicoli",
    "manovra-retromarcia pericolo-intralcio guida-veicolo carico-veicoli uso-corretto-strada prossimita-incrocio centro-abitato-pedone corteo-centro-abitato incrocio-urbano strada-extraurbana-notte evitare-pericolo condizioni-traffico-intenso svolta-destra impegno-delle-corsie cambio-corsia svolta-carreggiata-doppio-senso utilizzo-corsie-file-parallele attenzione-cambio-corsia svolte-cambi-direzioni strada-doppio-senso-marcia durante-marcia obbligo-precedenza vicinanza-incrocio corrispondenza-incroci proprieta-privata svolta-destra-autotreno inversione-marcia-conducente manovre-consentite incroci-circolazione-rotatoria arresto-veicolo auto-della-polizia immissione-flusso-della-circolazione partenza-margine-della-carreggiata retromarcia-immissione arresto-margine-destro-della-carreggiata mancato-rispetto-delle-norme utilizzo-specchi-retrovisori posizione-degli-specchi-retrovisori",
    "figura-642 figura-608 figura-615 figura-618 figura-662 figura-659 figura-640 figura-632 figura-646 figura-637 figura-643 figura-638 figura-667 figura-668 figura-610 figura-669 figura-665 figura-647 figura-655 figura-654 figura-613 figura-648 figura-650 figura-652 figura-617 figura-639 figura-651 figura-614 figura-664 figura-631 figura-663 figura-633 figura-607 figura-604 figura-636 figura-620 figura-616 figura-657 figura-660 figura-644 figura-606 figura-634 figura-661",
    "conducente-intende-sorpassare manovra-sorpasso tram-sorpassi spazio-necessario-sorpasso sorpasso-vietato sorpasso-prossimita-dosso pericolosita-sorpasso conducente-veicolo-sorpassare norme-generiche-sorpasso sorpasso-autostrada",
    "disco-orario-parchimetro conducente-autoveicolo-sosta prima-iniziare-guidare fermata-veicolo durante-fermata fermata-fuori-centri-abitati fermata-vietata fermate-cartelli-intersezione divieto-sosta-fermata cautele-durante-sosta sosta-fuori-centri-abitati zone-spazi-sosta zone-vietata-sosta zone-divieto-fermata zone-sosta-fermata-autobus soste-veicoli-persone-invalide sosta-cassonetti-rifiuti-urbani sosta-codice-strada-distributori sosta-sottrazione-punti sosta-emergenza discesa-veicolo",
    "ingombro-carreggiata-caduta-carico ingombro-avaria caduta-spargimento-materie-pericolose segnale-mobile-triangolare posizione-triangolo giubbotto-alta-visibilita divieto-circolazione traino-veicoli-avaria aree-servizio proiettori-anabbaglianti retromarcia-inversione-marcia ingorgo-uscita-immissione rampe-svincoli-autostradali automobilista-fermo-autostrada trasporto-animali-persone trasporto-traino-motocicli sistemazione-carico-veicoli sporgenza-carico sporgenza-longitudinale pannelli-gialli-arancioni regole-traino-veicoli ciclisti-velocipedi conducente-autovettura-autoveicolo rischi-strade-extraurbane massa-veicoli conducente-fuoristrada valutazioni-pericolo campo-visibilita circolazione-autocarri giubbotto-retroriflettente circolazione-dietro-veicolo traino-rimorchio numero-persone-trasportabili pannello-carichi-sporgenti comportamenti-guida-caravan dotazione-rimorchio conduzione-veicoli-rimorchio guida-veicoli-rimorchio carichi-organi-traino utilizzo-rimorchio",
    "luci-anabbaglianti dispositivi-utilizzare-durante-marcia obbligo-anabbaglianti uso-luci-anabbaglianti catadiottri funzione-catadiottri targa-posteriore-veicolo spie-auto simbolo-abbaglianti simbolo-fari-anabbaglianti simbolo-indicatori-direzione simbolo-quattro-frecce utilizzo-degli-indicatori-direzione necessita-utilizzo-indicatori-direzione uso-abbaglianti uso-intermittente-proiettori-profondita uso-proiettori-fuori-centri-abitati spia-temperatura-liquido-raffreddamento spia-della-batteria spia-pressione-olio spia-impianto-frenante simbolo-cinture-sicurezza",
    "cintura-sicurezza veicoli-airbag poggiatesta situazioni-particolari-sicurezza casco-obbligatorio scopo-utilizzo-cinture-sicurezza sistemi-trasporto-bambini caratteristiche-airbag utilizzo-casco stivali-uso-motociclistico guanti-uso-motociclistico giacche-indumenti-motociclistico",
    "veicoli-strade-pubbliche documenti-circolazione targhe-veicoli abilitazioni-patente-am patente-categoria-a1 patente-categoria-a2 patente-categoria-a patente-categoria-b1 patente-categoria-b codice-armonizzato-96 patente-categoria-be ritiro-patente-guida revisione-patente-guida revoca-patente-guida sospensione-patente-guida violazioni-decurtazione-punti-patente perdita-punti-patente validita-delle-patenti-guida",
    "causa-probabile-incidenti caso-pioggia aquaplanning strade-coperte-neve tratti-strada-ghiacciati nebbia-fitta obblighi-dopo-incidente-stradale salita-discesa-passeggero infossamento tamponamenti-stradali pannelli-galleria",
    "segni-stanchezza eccesso-bevande-alcoliche idoneita-alla-guida assunzione-droghe guida-alimentazione guida-stato-ebbrezza soccorso-ferito primo-soccorso infortunato-ferita-sanguinante emorragia-esterna corpo-estraneo-occhio stato-shock ferito-stato-shock ferito-stato-incoscienza infortunato-della-strada infortunato-fratture-agli-arti ferito-ustionato attivita-soccorritore cause-shock assunzione-alcool occhiali-lenti-contatto",
    "risarcimento-danni responsabile-sinistro-stradale responsabilita-penale casi-responsabilita-penale responsabilita-civile assicurazione responsabilita-danni assicurazione-scaduta fondo-garanzia-vittime-strada furto-incendio massimali-della-polizza formula-bonus-malus coperture-assicurazione imprese-assicuratrici psicologia-traffico",
    "consumi-carburante rumori-fastidiosi rumore-veicoli-motore diminuire-rumore rimorchi-pneumatici inquinamento-aria inquinamento-atmosferico iniettori-fumi-scarico accorgimenti-ridurre-inquinamento sostituzione-filtri salvaguardare-ambiente aumento-limitazione-consumi veicoli-modificati scarico-smaltimento divieti-generici",
    "forza-aderente aumento-della-forza-aderente coefficiente-aderenza coefficiente-basso-aderenza conduzione-motociclo asfalto-forza-aderente percorrenza-curva ribaltamento-curva forza-ribaltante funzioni pressione-gonfiaggio pneumatici-tubeless pneumatici-neve sostituzione-ruota frenate-emergenza rischio-incendio-veicolo varie-manutenzione pulizia-cristalli condizioni-pneumatici frenata-freno-stazionamento frenatura-poco-efficiente sospensioni-veicolo-motore cause-sospensioni-inefficienti ammortizzatori-sovraccarico ammortizzatori-veicoli-motore sterzo-servosterzo impianto-scarico interruttore-emergenza catena-trasmissione livello-olio-liquidi"
  ];
  const bySlug = new Map(), byId = new Map();
  chapters.forEach((row,index)=>{
    const ids = row.split(' ').map(slug=>{
      const id = 'tp'+String(byId.size+1).padStart(4,'0')+'_'+slug;
      const topic = {id, slug, chapter:String(index+1)};
      byId.set(id,topic);
      bySlug.set(slug,topic);
      return id;
    });
    chapters[index] = ids;
  });

  // Short, readable ranges for deliberately combined selections.
  function ranges(values) {
    const ordered = [...new Set(values.map(Number))].sort((a,b)=>a-b);
    const result = [];
    for (let i=0;i<ordered.length;i++) {
      const first = ordered[i];
      while (ordered[i+1] === ordered[i]+1) i++;
      result.push(first === ordered[i] ? String(first) : first+'-'+ordered[i]);
    }
    return result.join(',');
  }
  function expand(text,max) {
    const result = new Set();
    if (!text || text.length>200) return [];
    for (const part of text.split(',')) {
      if (!/^\d{1,2}(-\d{1,2})?$/.test(part)) return [];
      const [a,b=a] = part.split('-').map(Number);
      if (a<1 || b>max || a>b) return [];
      for(let n=a;n<=b;n++) result.add(n);
    }
    return [...result];
  }
  function chapterList(list) {
    if (!list) return '';
    const numbers = expand(list,25);
    return numbers.length ? '/capitoli-'+ranges(numbers) : '';
  }
  const route = (path,params={})=>{
    const dst = url(path);
    for(const [k,v] of Object.entries(params)) if(v) dst.searchParams.set(k,v);
    return dst;
  };
  const clean = input=>{
    const u=url(input);
    if(u.origin!==base) return u.href;
    const path=u.pathname.replace(/\/+$/,'') || '/';
    const p=u.searchParams, get=k=>p.get(k);
    const c=get('chapter'), t=byId.get(get('topic')), list=get('chapters');
    const chapter = c && number.test(c) ? Number(c) : 0;
    const page = number.test(get('page')) && +get('page')>1 ? '/pagina-'+Number(get('page')) : '';
    if(path==='/risultato') return '/risultato';
    if (path==='/home') {
      if (get('libro')==='all') return '/quiz-book';
      if (get('libro')==='magic') return '/magic-book/copertina';
    }
    if (path==='/studia-quiz' || path==='/study-quiz') {
      if (get('bank')==='all') {
        if (!chapter) return '/quiz-book/studia';
        const part='/quiz-book/capitolo-'+chapter;
        if(get('read')!=='1') return part;
        return (t && +t.chapter===chapter ? '/quiz-book/'+t.slug : part+'/tutto')+page;
      }
      if(get('view')==='videos') {
        const group=get('group'), kind=get('kind'), lesson=get('lesson');
        return '/video'+(get('saved')==='1'?'/preferiti':'')
          + (/^\d{1,2}$/.test(group)?'/capitolo-'+Number(group):['parole','guide','trucchi'].includes(group)?'/'+group:'')
          + (['teoria','quiz','misto','parole','guide'].includes(kind)?'/tipo-'+kind:'')
          + (/^([a-zA-Z0-9_-]{11}|facebook-[a-zA-Z0-9]+)$/.test(lesson)?'/lezione-'+lesson:'');
      }
      if(get('view')==='figures') {
        const category=get('category'), fig=get('figure');
        return '/figure'+(category && /^[\w-]+$/.test(category)?'/'+category:'')
          +(fig && /^[\w-]+$/.test(fig)?'/figura-'+fig.replace(/^fig(?=\d)/,''):'');
      }
      if(chapter) return '/magic-book/studia/capitolo-'+chapter;
      if(get('bank')==='magic') return '/magic-book/studia';
      return get('view')==='chapters'?'/studia':'/studia-quiz';
    }
    let m=path.match(/^\/studia-quiz\/capitolo-(\d+)$/);
    if(m) return '/magic-book/studia/capitolo-'+Number(m[1]);
    if(path==='/quizbank' || (path==='/quiz' && get('source')==='quizbank')) {
      const sheet=get('scheda');
      const dest=/^\d{1,2}$/.test(sheet) ? pad(sheet) : p.has('scheda')?'non-valida':'';
      return '/quizbank'+(dest?'/'+dest:'')+(path==='/quiz'?'/quiz':'');
    }
    if(path==='/quiz' && get('source')==='all') {
      if(get('study')==='1' && number.test(list)) {
        const prefix='/quiz-book/capitolo-'+Number(list);
        if(t && t.chapter===list) return '/quiz-book/'+t.slug+'/quiz';
        if(get('topics')) {
          const ids=chapters[Number(list)-1]||[];
          const selection=get('topics').split(',').map(id=>ids.indexOf(id)+1);
          if(selection.length && !selection.includes(0)) return prefix+'/argomenti-'+ranges(selection)+'/quiz';
        }
        return prefix+'/quiz';
      }
      return '/quiz-book/quiz'+chapterList(list);
    }
    if(path==='/quiz' && /^exam(30|80)$/.test(get('mode'))) return '/quiz/esame-'+get('mode').slice(4);
    if(path==='/quiz' && /^\d{1,2}$/.test(list)) return '/quiz/capitolo-'+pad(list);
    if ((path==='/quiz' || path==='/quiz/multi') && list) {
      return '/quiz/multi'+chapterList(list);
    }
    if(path==='/quiz/prova-gratis' || path==='/studia-quiz/prova-gratis') {
      return path+(chapter?'/capitolo-'+chapter:'')+(get('mix')==='1'?'/misto':'');
    }
    if(path==='/errori') {
      const kind=get('tipo'), n=get('capitolo');
      return '/errori'+(['quiz','figure','parole','argomenti','capitoli'].includes(kind)?'/'+kind:'')
        +(number.test(n)?'/capitolo-'+Number(n):'');
    }
    if(path==='/aggiungi-spiegazioni') {
      return '/admin/audio'+(get('controllo-audio')==='1'?'/controllo':get('exam')==='80'?'/esame-80':
        number.test(get('capitolo'))?'/capitolo-'+Number(get('capitolo')):'');
    }
    if(path==='/aula') return '/admin/aula'+u.hash;
    if(path==='/' && get('trialOffer')==='1') return '/prova-gratis/offerta';
    return path+u.hash;
  };

  function decode(path) {
    let m;
    if(path==='/risultato') return route('/statistiche');
    if(path==='/quiz-book') return route('/home',{libro:'all'});
    if(path==='/magic-book/copertina') return route('/home',{libro:'magic'});
    if(path==='/profilo' || path==='/admin/video') return route('/home');
    if(/^\/admin\/(studenti|promo|in-scadenza|scaduti|duplicati)$/.test(path)) return route('/admin');
    if(path==='/quiz-book/studia') return route('/studia-quiz',{bank:'all'});
    if(path==='/studia') return route('/studia-quiz',{view:'chapters'});
    if(path==='/magic-book/studia') return route('/studia-quiz',{view:'chapters',bank:'magic'});
    if((m=path.match(/^\/magic-book\/studia\/capitolo-(\d+)$/))) return route('/studia-quiz/capitolo-'+pad(m[1]));
    if((m=path.match(/^\/quiz-book\/quiz(?:\/capitoli-([\d,-]+))?$/))) {
      return route('/quiz',{source:'all',chapters:expand(m[1],25).join(',')});
    }
    if((m=path.match(/^\/quiz-book\/([\w-]+)(?:\/(tutto|argomenti-[\d,-]+))?(?:\/(quiz|pagina-\d+))?$/))) {
      const topic=bySlug.get(m[1]);
      const chapter=topic?.chapter || m[1].match(/^capitolo-(\d+)$/)?.[1];
      if(!chapter) return route('/studia-quiz',{bank:'all'});
      if(m[3]==='quiz') {
        const ids=chapters[Number(chapter)-1]||[];
        const topics=expand(m[2]?.slice(10),ids.length).map(n=>ids[n-1]).join(',');
        return route('/quiz',{source:'all',study:'1',chapters:chapter,topic:topic?.id,topics});
      }
      return route('/studia-quiz',{bank:'all',chapter,topic:topic?.id,
        read:(topic || m[2]==='tutto')?'1':'',page:m[3]?.slice(7)});
    }
    if((m=path.match(/^\/quizbank\/(\d+|non-valida)(\/quiz)?$/))) {
      const scheda=/^\d{1,2}$/.test(m[1])?String(Number(m[1])):'invalid';
      return m[2]?route('/quiz',{source:'quizbank',scheda}):route('/quizbank',{scheda});
    }
    if(path==='/quizbank/quiz') return route('/quiz',{source:'quizbank'});
    if((m=path.match(/^\/quiz\/multi\/capitoli-([\d,-]+)$/))) return route('/quiz/multi',{chapters:expand(m[1],25).join(',')});
    if((m=path.match(/^\/(quiz|studia-quiz)\/prova-gratis(?:\/capitolo-(\d+))?(\/misto)?$/))) {
      return route('/'+m[1]+'/prova-gratis',{chapter:m[2],mix:m[3]?'1':''});
    }
    if(path==='/prova-gratis/offerta') return route('/',{trialOffer:'1'});
    if((m=path.match(/^\/video(?:\/(preferiti))?(?:\/(capitolo-\d+|parole|guide|trucchi))?(?:\/tipo-(\w+))?(?:\/lezione-([\w-]+))?$/))) {
      return route('/studia-quiz',{view:'videos',saved:m[1]?'1':'',group:m[2]?.startsWith('capitolo-')?pad(m[2].slice(9)):m[2],kind:m[3],lesson:m[4]});
    }
    if((m=path.match(/^\/figure(?:\/(?!figura-)([\w-]+))?(?:\/figura-([\w-]+))?$/))) {
      return route('/studia-quiz',{view:'figures',category:m[1],figure:m[2] && (/^\d+$/.test(m[2])?'fig'+m[2]:m[2])});
    }
    if((m=path.match(/^\/errori(?:\/(quiz|figure|parole|argomenti|capitoli))?(?:\/capitolo-(\d+))?$/))) {
      return route('/errori',{tipo:m[1],capitolo:m[2]});
    }
    if((m=path.match(/^\/admin\/audio(?:\/(controllo|esame-80|capitolo-\d+))?$/))) {
      return route('/aggiungi-spiegazioni',{'controllo-audio':m[1]==='controllo'?'1':'',exam:m[1]==='esame-80'?'80':'',capitolo:m[1]?.startsWith('capitolo-')?m[1].slice(9):''});
    }
    return url(path);
  }
  // UI details (search text, library return, checked cards) are intentionally
  // not in copied links. They stay with the entry for reload and back/forward.
  const uiKeys = ['from','picked','topics','ritorno','q','feature'];
  const pendingKey='magic.route.once.v1';
  function controls(source,destination) {
    const data={};
    for (const k of uiKeys) {
      const value=source.searchParams.get(k);
      if(value && value.length<=6000 && !(k==='topics' && destination.endsWith('/quiz'))) data[k]=value;
    }
    return Object.keys(data).length ? {path:destination, data} : null;
  }
  function read(input,view) {
    const src=url(input);
    const dst=decode(src.pathname.replace(/\/+$/,'') || '/');
    if(view?.path===src.pathname) for(const key of uiKeys) {
      if(typeof view.data?.[key]==='string') dst.searchParams.set(key,view.data[key]);
    }
    for(const [k,v] of src.searchParams) dst.searchParams.set(k,v);
    dst.hash=src.hash;
    return dst;
  }
  function current() {
    return read(root.location.href,root.history.state?.magicView);
  }
  function write(method,state,target) {
    const src=url(target);
    if(src.origin!==base) throw new Error('Invalid application destination');
    const dest=clean(src);
    const next={...state};
    delete next.magicView;
    const view=controls(src,dest);
    if(view) next.magicView=view;
    root.history[method](next,'',dest);
  }
  function carry(view) {
    if (!view) return;
    try { root.sessionStorage.setItem(pendingKey,JSON.stringify({...view,expires:Date.now()+15000})); } catch {}
  }
  function visit(target) {
    const dest=clean(target);
    carry(controls(url(target),dest));
    return dest;
  }
  const linkState=new WeakMap();
  function link(anchor,target) {
    const dest=clean(target);
    anchor.setAttribute('href',dest);
    const view=controls(url(target),dest);
    if(view) linkState.set(anchor,view);
    else linkState.delete(anchor);
  }
  function original(anchor) {
    return read(anchor.href,linkState.get(anchor));
  }
  function enter() {
    const src=url(root.location.href);
    let incoming;
    try {
      const value=root.sessionStorage.getItem(pendingKey);
      if(value) {
        root.sessionStorage.removeItem(pendingKey);
        const pending=JSON.parse(value);
        if(pending.expires>Date.now() && pending.path===src.pathname) incoming=pending;
      }
    } catch {}
    const previous=root.history.state;
    const decoded=read(src,incoming||previous?.magicView);
    // Keep popups and book covers on their public route, even when their
    // underlying page is the home shell.
    const dest=src.pathname==='/risultato' ? '/statistiche' : clean(src);
    if (dest!==src.pathname+src.search+src.hash || incoming) {
      const state={...previous},view=controls(decoded,dest);
      delete state.magicView;
      if(view) state.magicView=view;
      root.history.replaceState(state,'',dest);
    }
    root.document.addEventListener('click',event=>{
      if(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button!==0) return;
      const anchor=event.target.closest?.('a');
      if(anchor && !anchor.target) carry(linkState.get(anchor));
    },true);
  }
  const api=Object.freeze({clean,read,current,link,original,visit,
    push:(state,title,target)=>write('pushState',state,target),
    replace:(state,title,target)=>write('replaceState',state,target)});
  if(root) {
    root.MagicRoutes=api;
    enter();
  } else if(typeof module!=='undefined') module.exports=api;
})(typeof window==='undefined'?null:window);
