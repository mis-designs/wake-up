// Approved display vocabulary. Speech fragments are evidence, never student-facing text.
// Match the Italian explanation, Bengali subtitles or a local English translation.
const terms=[
  ['Curva a destra','ডান দিকে বাঁক',/(?:curv[ae]|corva|curb|turn|bend).{0,26}\b(?:a ?destra|right)\b|\bright(?: hand)? (?:curve|turn|bend)|ডান ?দিক.{0,14}(?:বাঁক|মোড়|বিপদজনক মোড)|ডানে বাঁক/],
  ['Curva a sinistra','বাম দিকে বাঁক',/(?:curv[ae]|corva|curb|turn|bend).{0,26}\b(?:a ?sinistra|left)\b|\bleft(?: hand)? (?:curve|turn|bend)|বাম ?দিক.{0,14}(?:বাঁক|মোড়|বিপদজনক মোড)|বামে বাঁক/],
  ['Doppia curva','পরপর দুটি বাঁক',/\b(?:double (?:curve|bend)|doppia curva|due curve|two bends)\b|দুটি বাঁক|পরপর.{0,6}বাঁক/],
  ['Raggio della curva','বাঁকের ব্যাসার্ধ',/\b(?:raggio (?:di|della) (?:una )?curva|radius|curvature)\b|ব্যাসার্ধ/],
  ['Svolta','মোড় নেওয়া',/\b(?:svolt[ae]|svoltare|turning at|turn at the)\b|মোড় নে|দিক পরিবর্তন/],
  ['Distanza di sicurezza','নিরাপদ দূরত্ব',/\b(?:distanz[ae] di sicurezza|safety distance|safe distance|following distance|distance between (?:the )?(?:cars|vehicles))\b|নিরাপদ দূরত্ব|নিরাপত্তা দূরত্ব/],
  ['Distanza dal pericolo','বিপদ কত দূরে',/\b(?:distanz[ae] dal pericolo|(?:150|centocinquanta|one hundred and fifty) (?:metri|metres|meters)|distance (?:to|from) the danger)\b|(?:১৫০|150|দেড়শ).{0,4}মিটার|বিপদ কত দূর|মোড় পর্যন্ত দূরত্ব|নির্দিষ্ট দূরত্ব|মিটার.{0,10}মিটার|সাইন.{0,22}মিটার/],
  ['Visibilità','দৃশ্যমানতা',/\b(?:visibilita|visibility|line of sight|blind (?:spot|bend|curve)|visuale libera|limited view|view is blocked)\b|দৃশ্যমানতা|দৃষ্টিসীমা|সামনে কতটুকু দেখা|কম দেখা যা|বিজিবি ?লিতা|দৃষ্টিও সেখানে/],
  ['Sorpasso','ওভারটেক',/\b(?:sorpass(?:o|i|are|ato|a)|overtak(?:e|es|ing)|sorpas[so]*)\b|ওভারটেক|অতিক্রম করা/],
  ['Frenata','ব্রেক করা',/\b(?:fren(?:o|i|are|ata|ando)|brak(?:e|ing|es)|stopping distance)\b|ব্রেক|থামার দূরত্ব/],
  ['Tempi di reazione','প্রতিক্রিয়ার সময়',/\b(?:reaction time|tempo di reazione|spazio di reazione|reflexes|riflessi)\b|প্রতিক্রিয়ার সময়/],
  ['Limiti di velocità','গতিসীমা',/\b(?:speed limits?|limit[ie] di velocita|maximum speed|velocita massima)\b|গতিসীমা|সর্বোচ্চ গতি/],
  ['Velocità','গতি',/\b(?:velocita|speed|slow down|slowing down|rallentare|accelerat(?:e|ion))\b|গতি কম|গাড়ির গতি|স্পিড/],
  ['Aderenza','চাকার গ্রিপ',/\b(?:aderenza|grip|traction|friction|skidding|slippery|scivolosa)\b|গ্রিপ|ঘর্ষণ|পিচ্ছিল/],
  ['Traiettoria','চলার পথ',/\b(?:traiettori[ae]|trajector(?:y|ies)|driving line|cut the (?:corner|curve)|tagliare la curva)\b|চলার পথ|বাঁক কাট|শর্টকাট/],
  ['Corsie','লেন',/\b(?:corsi[ae]|lanes?|lane change|change lanes)\b|লেন পরিবর্তন|লেন বদল/],
  ['Segnaletica orizzontale','রাস্তার দাগ',/\b(?:linea (?:continua|discontinua|tratteggiata)|striscia (?:continua|discontinua)|road markings?|(?:solid|dashed|continuous|broken) (?:white )?line)\b|রাস্তার দাগ|একটানা লাইন/],
  ['Pannelli integrativi','অতিরিক্ত প্যানেল',/\b(?:pannell[oi] integrativ[oi]|(?:additional|supplementary) (?:panels?|plates?|signs?))\b|অতিরিক্ত প্যানেল/],
  ['Precedenza','অগ্রাধিকার',/\b(?:precedenza|right of way|give way|priority|yield sign)\b|অগ্রাধিকার|আগে যেতে/],
  ['Incroci','রাস্তার সংযোগস্থল',/\b(?:incroci[oi]|intersezion[ei]|intersection[s]?|junctions?|crossroads?)\b|চৌরাস্তা|সংযোগ ?স্থল/],
  ['Rotatoria','গোলচত্বর',/\b(?:rotatori[ae]|roundabout[s]?)\b|গোলচত্বর/],
  ['Sosta e fermata','পার্কিং ও থামা',/\b(?:sosta|fermata|parking|no stopping|parcheggi[ao])\b|পার্কিং|গাড়ি পার্ক কর|ফেরমাতা|ফের্মাতা|থামানো নিষেধ/],
  ['Inversione di marcia','ইউ টার্ন',/\b(?:inversione (?:di marcia|a u)|u ?turns?)\b|ইউ টার্ন/],
  ['Retromarcia','পেছনে চালানো',/\b(?:retromarcia|reverse gear|reversing|driving backwards)\b|রিভার্স|পেছনে চালা/],
  ['Semaforo','ট্রাফিক লাইট',/\b(?:semafor[oi]|traffic lights?|red light|green light)\b|ট্রাফিক লাইট/],
  ['Pedoni','পথচারী',/\b(?:pedon[ei]|pedonale|pedestrians?|zebra crossing|crosswalk)\b|পথচারী/],
  ['Passaggio a livello','রেলক্রসিং',/\b(?:passaggio a livello|level crossing|rail(?:road|way) crossing)\b|রেলক্রসিং|রেল ক্রসিং/],
  ['Strada deformata','অসমতল রাস্তা',/\b(?:strada deformata|uneven road|bumpy road)\b|অসমতল রাস্তা/],
  ['Dosso e cunetta','উঁচু ও নিচু রাস্তা',/\b(?:doss[oi]|cunett[ae]|speed bumps?|road humps?)\b|স্পিড ব্রেকার/],
  ['Animali selvatici','বন্য প্রাণী',/\b(?:animali selvatici|wild animals?|deer)\b|বন্য প্রাণী|হরিণ/],
  ['Animali domestici','গৃহপালিত প্রাণী',/\b(?:animali domestici|domestic animals?|livestock|cattle)\b|গৃহপালিত প্রাণী/],
  ['Pioggia','বৃষ্টি',/\b(?:rain(?:ing|y)?|pioggia|bagnata|wet road)\b|বৃষ্টি/],
  ['Neve e ghiaccio','তুষার ও বরফ',/\b(?:snow|ice|snowy|icy|neve|ghiaccio)\b|তুষার|বরফ/],
  ['Nebbia','কুয়াশা',/\b(?:fog|foggy|nebbia)\b|কুয়াশা/],
  ['Vento','বাতাস',/\b(?:crosswind|strong wind|gusts of wind|vento laterale)\b|দমকা বাতাস/],
  ['Pneumatici','টায়ার',/\b(?:pneumatic[oi]|tyres?|tires?|tread depth)\b|টায়ার/],
  ['Ciclomotori','মোপেড',/\b(?:ciclomotor[ei]|mopeds?)\b|মোপেড/],
  ['Motocicli','মোটরসাইকেল',/\b(?:motocicl[oi]|motorcycles?|motorbikes?)\b|মোটরসাইকেল/],
  ['Ciclisti','সাইকেল আরোহী',/\b(?:ciclist[ai]|biciclett[ae]|cyclists?|bicycles?|cycle lane)\b|সাইকেল আরোহী/],
  ['Casco','হেলমেট',/\b(?:helmets?|casco|caschi)\b|হেলমেট/],
  ['Cinture di sicurezza','সিট বেল্ট',/\b(?:cintur[ae] di sicurezza|seat ?belts?)\b|সিট বেল্ট/],
  ['Primo soccorso','প্রাথমিক চিকিৎসা',/\b(?:primo soccorso|first aid|ambulanz[ae]|ambulance)\b|প্রাথমিক চিকিৎসা/],
  ['Autostrada','মোটরওয়ে',/\b(?:autostrad[ae]|motorways?|highways?|expressways?)\b|মোটরওয়ে/],
  ['Tornante','হেয়ারপিন মোড়',/\b(?:tornant[ei]|hairpin)\b|হেয়ার ?পিন|খুব তীক্ষ্ণ মোড়|তোর ?না ?আনতে|তোরনান/],
  ['Forza centrifuga','কেন্দ্রাতিগ বল',/\b(?:forza centrifuga|centrifugal force)\b|কেন্দ্রাতিগ|কেন্দ্রবিমুখ|বাইরের দিকে (?:ছিটকে|ঠেলে)/],
  ['Ruotino','অস্থায়ী চাকা',/\b(?:ruotino|spare wheel)\b|অস্থায়ী চাকা|ছোট চাকা|রুওতিনো/],
  ['Controllo del veicolo','গাড়ির নিয়ন্ত্রণ',/\b(?:perdere il controllo|loss of control)\b|নিয়ন্ত্রণ হার|নিয়ন্ত্রণের বাইরে/],
  ['Margine destro','ডান পাশের কিনারা',/\b(?:margine destro|right edge)\b|ডান (?:দিকে|পাশে)র কিনার|ডান প্রান্ত/],
  ['Tipi di strada','রাস্তার ধরন',/\b(?:tipi di strad[ae]|types of road)\b|তিন ধরনের রাস্তা|রাস্তার ধরন/],
  ['Divieti','নিষেধাজ্ঞা',/\b(?:divieti|prohibitions)\b|চারটি নিষেধ|কাজ নিষেধ|নিষেধাজ্ঞা/],
  ['Esempi di quiz','কুইজের উদাহরণ',/\b(?:quiz(?:zes)?|true or false|vero o falso|exam questions?)\b|কুইজের প্রশ্ন|প্রথম প্রশ্ন|দ্বিতীয় প্রশ্ন|সত্য নাকি মিথ্যা|ভেরো.{0,8}ফালসো/]
].map(([it,bn,pattern])=>[it,bn,new RegExp(pattern.source.normalize('NFC'),'u')]);

export function speechTopics(cues,duration){
  const found=new Map();
  for(const cue of cues){
    if(!Number.isFinite(cue.start)||cue.start<0||cue.start>=duration||typeof cue.label!=='string')continue;
    const phrase=cue.label.slice(0,600).toLowerCase().normalize('NFC').replace(/[àá]/g,'a').replace(/[-’']/g,' ').replace(/\s+/g,' ').trim();
    // Discard looping speech-decoder output instead of making it look like strong evidence.
    if(!phrase||/(.{4,48})\1{3}/u.test(phrase))continue;
    for(const [it,bn,pattern] of terms){
      if(!pattern.test(phrase))continue;
      if(/(?:বৃষ্টি|কুয়াশা|তুষার|বরফ|কুয়াসা) (?:নেই|নয়)|\b(?:no|without) (?:rain|fog|snow|ice)\b/u.test(phrase)
        && ['Pioggia','Nebbia','Neve e ghiaccio'].includes(it))continue;
      if(!found.has(it))found.set(it,[]);
      const hits=found.get(it);
      if(!hits.length||cue.start-hits.at(-1).time>=1)hits.push({time:cue.start,label:it+' • '+bn});
      if(it==='Limiti di velocità')break;
    }
  }
  const options=[];
  for(const [it,hits] of found){
    let best;
    for(let i=0,end=0;i<hits.length;i++){
      while(end<hits.length&&hits[end].time<=hits[i].time+32)end++;
      const score=end-i;
      if(!best||score>best.score)best={...hits[i],score};
    }
    if(it==='Esempi di quiz'&&best.score===1&&duration>240)continue;
    if(best.time-hits[0].time<=30)best.time=hits[0].time;
    // A passing example (a motorcycle, say) should not displace a sustained subject like overtaking.
    best.score+=Math.min(hits.length,10)*0.25;
    best.first=hits[0].time;
    options.push(best);
  }
  const left=options.find(t=>t.label.startsWith('Curva a sinistra'));
  const right=options.find(t=>t.label.startsWith('Curva a destra'));
  if(left&&right&&Math.abs(left.first-right.first)<26){
    options.splice(options.indexOf(left),1);
    right.time=Math.min(left.first,right.first);right.score+=left.score;
    right.label='Curva a destra e a sinistra • ডান ও বাম দিকের মোড়';
  }
  // Prefer repeated mentions around a change of topic. Never pad a short clip with fake markers.
  const gap=duration<=100?10:14;
  const chosen=[];
  for(const item of options.sort((a,b)=>b.score-a.score||a.time-b.time)){
    if(chosen.every(c=>Math.abs(c.time-item.time)>=gap))chosen.push(item);
    if(chosen.length>=Math.min(45,Math.max(3,Math.ceil(duration/22))))break;
  }
  return chosen.length<2?[]:chosen.sort((a,b)=>a.time-b.time).map(c=>({start:Math.round(c.time*1000)/1000,label:c.label}));
}
