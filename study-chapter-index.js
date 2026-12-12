(() => {
  // Foundations first, then the related diagrams, followed by the remaining catalogue topics.
  const lessons = [
    ["tp0012_strada-definizione", "La strada"],
    ["tp0014_carreggiata", "La carreggiata"],
    ["tp0016_corsia", "La corsia"],
    ["tp0019_banchina", "Banchina"],
    ["tp0020_marciapiede", "Marciapiede"],
    ["tp0004_attraversamento-pedonale", "Attraversamenti pedonali"],
    ["tp0006_isola-traffico", "Isola di traffico"],
    ["tp0021_salvagente", "Salvagente"],
    ["tp0008_intersezione-raso", "Intersezione a raso"],
    ["tp0007_intersezione-livelli-sfalsati", "Intersezione a livelli sfalsati"],
    ["tp0009_zona-traffico-limitato", "Zona a traffico limitato"],
    ["tp0011_aree-pedonali", "Area pedonale"],
    ["tp0022_passo-carrabile", "Passo carrabile"],
    ["tp0010_passaggio-livello", "Passaggi a livello"],
    ["tp0013_autostrada", "Autostrada"],
    ["tp0005_strade-extraurbane-principali", "Strade extraurbane principali"],
    ["tp0015_parti-carreggiata", "Parti della carreggiata"],
    ["tp0001_carreggiata-doppio-senso", "Carreggiata a doppio senso"],
    ["tp0003_strada-tre-carreggiate", "Strada a tre carreggiate"],
    ["tp0002_strada-sei-corsie", "Strada a sei corsie"],
    ["tp0017_corsia-accelerazione", "Corsia di accelerazione"],
    ["tp0018_corsia-decelerazione", "Corsia di decelerazione"]
  ];
  const order = new Map(lessons.map(([id], index) => [id, index]));
  const names = {
    ...Object.fromEntries(lessons),
    "tp0024_tricicli-motore":"Tricicli a motore", "tp0026_macchine-agricole":"Macchine agricole",
    "tp0029_strisce-pannelli-retroriflettenti":"Strisce e pannelli retroriflettenti", "tp0034_traffico-intenso":"Traffico intenso", "tp0028_autocaravan-camper":"Autocaravan (camper)",
    "tp0035_file-veicoli":"Circolazione in fila", "tp0036_centro-abitato":"Guida nei centri abitati", "tp0037_segnaletica-stradale":"Rispetto della segnaletica",
    "tp0038_gare-velocita":"Gare di velocità", "tp0039_inquinamento-strade":"Pulizia e sicurezza della strada", "tp0040_comportamento-conducente":"Comportamento del conducente",
    "tp0041_attenzion-conducente":"Attenzione alla guida", "tp0042_prudenza-conducente":"Prudenza verso gli altri utenti",
    "tp0044_conducente-precedenze":"Precedenza ai pedoni con bastone bianco o bianco-rosso", "tp0045_vicinanza-pedonale":"In prossimità degli attraversamenti pedonali",
    "tp0046_bambini-semaforo":"Bambini al semaforo", "tp0047_piazzole":"Fermate dello scuolabus", "tp0048_taxi-conducente":"Posteggi taxi",
    "tp0049_ciclisti-pedoni":"Sorpasso di ciclisti e pedoni", "tp0050_gravidanza-carrozzine":"Donne in gravidanza e persone con carrozzine"
  };
  const namesBn = {
    "tp0039_inquinamento-strade":"রাস্তা পরিষ্কার ও নিরাপদ রাখা", "tp0044_conducente-precedenze":"সাদা বা সাদা-লাল ছড়ি ব্যবহারকারী পথচারীকে আগে যেতে দেওয়া",
    "tp0047_piazzole":"স্কুলবাসের স্টপ", "tp0049_ciclisti-pedoni":"সাইকেল আরোহী ও পথচারীকে পাশ কাটানো"
  };
  function topicLabel(id, it, bn) {
    return {title:names[id] || it.charAt(0).toLocaleUpperCase("it") + it.slice(1), titleBn:namesBn[id] || bn};
  }

  function orderedTopics(topics) {
    return topics.map(topic => ({...topic, ...topicLabel(topic.id, topic.title, topic.titleBn)}))
      .sort((a, b) => (order.get(a.id) ?? lessons.length) - (order.get(b.id) ?? lessons.length));
  }

  const sections = new Map([
    ["tp0012_strada-definizione", "La strada e le sue parti"],
    ["tp0023_ciclomotori", "Tipi di veicoli"],
    ["tp0034_traffico-intenso", "Comportamento alla guida"]
  ]);
  window.MagicChapterIndex = {orderedTopics, topicLabel, sectionTitle: id => sections.get(id)};
})();
