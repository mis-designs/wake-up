// TMM · miniature in movimento. Coordinates are local to the 480 x 252 illustrated header.
function illustration(n,still=false,uid='s'+n){
 const g=(v,x=0,y=0,s=1,r=0)=>'<g transform="translate('+x+' '+y+') rotate('+r+') scale('+s+')">'+v+'</g>';
 const rep=(count,draw)=>Array.from({length:count},(_,i)=>draw(i)).join('');
 const a=(key,values,d=7,t=0,timing='')=>still?'':'<animate attributeName="'+key+'" values="'+values+'" dur="'+d+'s" begin="'+t+'s" '+(timing?'keyTimes="'+timing+'"':'')+' repeatCount="indefinite"/>';
 const motion=(op,values,d=7,t=0,timing='')=>still?'':'<animateTransform attributeName="transform" type="'+op+'" values="'+values+'" dur="'+d+'s" begin="'+t+'s" '+(timing?'keyTimes="'+timing+'"':'')+' repeatCount="indefinite"/>';
 const move=(v,coords,d,t,timing)=>'<g>'+motion('translate',coords,d,t,timing)+v+'</g>';
 const turn=(v,deg,d,t,timing)=>'<g>'+motion('rotate',deg,d,t,timing)+v+'</g>';
 const fade=(v,levels,d,t,timing)=>'<g>'+a('opacity',levels,d,t,timing)+v+'</g>';
 const line=(path,c,w=2,extra='')=>'<path fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linejoin="round" stroke-linecap="round" d="'+path+'">'+extra+'</path>';
 const p=(path,c,extra='')=>'<path d="'+path+'" fill="'+c+'">'+extra+'</path>';
 const rect=(x,y,w,h,f,r=0,extra='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+f+'">'+extra+'</rect>';
 const dot=(x,y,r,f,extra='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+f+'">'+extra+'</circle>';
 const oval=(x,y,rx,ry,c)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+c+'"/>';
 const type=(label,x,y,size,c='#fff')=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" fill="'+c+'" font-family="Exo,Arial,sans-serif" font-weight="800" font-size="'+size+'">'+label+'</text>';
 const use=name=>'url(#'+name+')';
 const grad=(key,colors,hor=false)=>'<linearGradient id="'+key+'" x2="'+(hor?1:0)+'" y2="'+(hor?0:1)+'">'+colors.map((c,i)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="'+c+'"/>').join('')+'</linearGradient>';
 const ink='#0b3135',dark='#092329',ivory='#fffae2',gold='#ffd168',ruby='#ee5545',mint='#bfe3ce',glass=use('glass');
 const palettes=[
 ['#51a89e','#ffda91','#fff0c0','#71ac94','#388273','#1b6058','#b6cb7e'],
 ['#6cadd4','#ffcb92','#fff6c1','#87aeae','#4d8787','#295a63','#9fc6a7'],
 ['#182d48','#59679b','#ffb8a2','#526586','#294a68','#142f43','#508078'],
 ['#698fae','#c3dfec','#fff2c4','#9bb9c8','#5a8b9b','#264e61','#e7f2ef'],
 ['#415c83','#e69379','#ffdd8d','#9f8483','#745e70','#343d55','#c68957'],
 ['#264f64','#7ba8ae','#c9d8c6','#789d9b','#407680','#164750','#76a291']
 ];
 const mood=[0,0,1,4,0,1,0,4,1,0,0,3,1,4,0,1,0,0,0,1,0,3,5,2,4,0,1,5,1,4,1,0,0,4,1,0,4,1,0][n];
 const [top,horizon,sun,far,mid,deep,land]=palettes[mood];
 const defs='<defs>'+grad('air',[top,horizon,sun])+grad('glass',['#417886','#19434e','#102e35'])+grad('road',['#395563','#233d42','#192c35'])+grad('paint',['#fff5b0','#ffbe4d','#d86c32'])+grad('steel',['#d4e5e3','#789ba4','#476575'])+grad('leather',['#2e6870','#17454a','#0d2f3c'],true)+grad('light',['#fefbfd','#e5ece5','#a9c5c6'])+
 '<radialGradient id="glow"><stop stop-color="'+sun+'"/><stop offset="1" stop-color="'+sun+'" stop-opacity="0"/></radialGradient>'+
 '<linearGradient id="beam"><stop stop-color="#fff3bc" stop-opacity=".85"/><stop offset="1" stop-color="#fff7bf" stop-opacity=".04"/></linearGradient></defs>';
 function tree(x,y,k=1,kind=0,col=ink){
  const crown=[p('M-3 0Q-16-13 0-84Q15-9 3 0Z',col)+p('M-7-13Q-9-33 0-84L-3-37L-1-42Z','#8bd28f59'),p('M0-82L-16-50H-10L-24-30H-15L-30-10Q0-3 30-10L15-30H24L10-50H16Z',col)+p('M0-82L-16-50L-4-55L-23-30L-2-38L-30-10L0-17Z','#ffffdd25'),dot(0,-39,23,col)+dot(-13,-28,14,col)+dot(13,-27,15,col)+p('M-19-29C-32-53-4-78 16-53Q-12-55-19-29','#fff9bd47')][kind];
  return g(rect(-2,-35,4,39,col)+crown,x,y,k);
 }
 function city(){
  return rep(12,i=>{
   const h=[38,54,62,24,80,40,52,31,49,60,37,44][i];
   const lit=mood===2||mood===4;
   return g(rect(0,0,42,h,i%2?mid:deep)+p('M0 0L12 -10H40L48 0Z',deep)+rect(8,-11,5,10,deep)+rect(32,0,10,h,deep)+rep(Math.floor(h/16)*2,j=>rect(5+j%2*13,5+Math.floor(j/2)*15,7,10,(i+j)%3===1&&lit?'#ffcd77':'#a3dbca80',1)),i*40,145-h)
  })+g(p('M-13 0V-67H13V0Z',deep)+p('M-17-67L0-101L17-67Z','#9b5042')+dot(0,-54,8,ivory)+line('M0-60V-54L5-52',ink,2),409,130,.93);
 }
 function vista(kind='country'){
   const moon=mood===2, snow=mood===3;
   const cx=[327,370,226,391,209,319][n%6],cy=59;
   let orb=g(dot(0,0,119,use('glow'))+dot(0,0,moon?20:30,moon?'#f5fcfe':sun)+(moon?dot(8,-5,17,'#3b5372'):''),cx,cy);
   let skyart=rect(0,0,480,155,use('air'))+move(orb,'0 6;0 -2;0 6',16)+
    (moon?rep(26,i=>dot((31+i*77)%480,7+(i*137)%76,i%4?.9:1.55,ivory,a('opacity','1;.25;1',2+i%4,-i))):move(p('M72 44Q101 42 110 37Q120 28 134 34Q155 27 180 38L240 44ZM289 60L338 56Q355 47 367 54Q377 50 402 56L460 60ZM355 23L396 20Q412 13 429 20L464 23Z','#fffbe37a'),'-20 0;25 0;-20 0',19))+
    p('M0 121L40 71L98 99L151 54L185 68L199 61L258 98L322 65L351 78L418 33L452 54L480 47V160H0Z',far)+
    p('M112 87L151 54L182 66L157 62L152 72L146 64ZM350 79L418 33L453 55L427 48L413 57L414 47L387 64L391 56Z',snow?'#fff':sun+'96')+
    p('M0 133L86 112L128 118L218 83L277 115L328 94L358 103L416 75L480 94V175H0Z',mid);
   if(kind==='coast')return skyart+rect(0,117,480,120,'#368f9c')+rep(14,i=>rect(136+(i*29)%296,118+i*3,12+(i*53)%64,1.8,i%3?'#a1e2d9':sun))+move(g(p('M0 0H43L36 6H5Z',ink)+p('M18-32V-3H0Z M21-26L36-4H21Z',ivory),276,135,.81),'0 0;38 1;0 0',17);
   return skyart+(kind==='town'?city():p('M0 125Q88 83 234 125Q390 125 480 83V167H0Z',deep)+
     rep(24,i=>tree(i*23,133-Math.pow((i*23-238)/65,2),.2+(i*37%18)/100,snow?1:0,deep)))+
    p('M0 123Q248 153 480 115V252H0Z',land)+
    p('M0 144Q172 121 311 156Q389 140 480 128V252H0Z',snow?'#bcd6dc':deep)+
    (kind==='town'? '':tree(145,151,1.15,snow?1:0)+tree(173,146,.86,snow?1:0)+tree(458,153,1.29,snow?1:0)+tree(438,146,.81,snow?1:0));
 }
 function road(y=153,dashes=true){
  return rect(0,y,480,260-y,use('road'))+rect(0,y,480,3,'#ecdbaf')+(dashes?rep(8,i=>p('M'+i*72+' '+(y+32)+'h48l-4 4h-50Z','#f3e7c7')):'')
 }
 function wheel(x,y,r=12){
  const spokes=rep(5,i=>g(line('M0-6V-2','#e1efed',1.8),0,0,1,72*i));
  return g(dot(0,0,12,dark)+dot(0,0,8,'#a4bfbe')+dot(0,0,6,'#35505a')+turn(spokes,'0;360',1)+dot(0,0,2,'#cad9cc'),x,y,r/12)
 }
 function car(color='url(#paint)',brake=false){
  return oval(0,1,64,5,'#08192152')+rect(-49,-14,99,10,ink,3)+
   p('M-54-10L-53-23Q-50-27-43-28L-33-42Q-28-46-7-46L10-45Q19-44 35-27L51-24Q61-21 61-9L53-7H-49Z',color)+
   p('M-40-28L-29-41Q-12-44 6-42Q15-42 29-27Z',glass)+p('M-25-40H-9L-22-29H-36ZM10-40L14-38L2-28H-5Z','#b6ecf737')+
   line('M-7-42L-8-28',ink,3)+line('M-8-26V-11M-25-25L-20-11M23-25L20-10','#0d2a344f',1.2)+
   line('M-46-26L32-25L52-22','#fff6c8a6',1.8)+rect(-3,-23,7,2,ink,1)+rect(50,-22,10,5,'#fff6bd',2)+rect(-54,-24,8,7,ruby,2)+
   (brake?fade(dot(-52,-21,14,'#ff453455')+dot(-52,-21,5,'#ff3321'),'0;0;1;1;0;0',6,0,'0;.26;.28;.68;.69;1'):'')+wheel(-34,-8)+wheel(37,-8);
 }
 function lorry(load='box'){
  return oval(0,4,93,7,'#09242d63')+rect(-83,-21,157,14,ink,4)+
   (load==='box'?rect(-84,-74,108,53,use('light'),4)+rep(9,i=>rect(-78+i*11,-70,2,39,'#52707825'))+rect(-84,-35,108,7,'#1d8182'):load)+
   p('M27-16V-63Q27-68 33-68H57L76-40V-11H28Z',use('paint'))+p('M38-59H57L69-39H38Z',glass)+rect(31,-35,43,4,'#c9693a')+rect(68,-25,9,7,ivory,2)+rect(32,-52,3,24,ink)+wheel(-65,-9,14)+wheel(-34,-9,14)+wheel(56,-9,14)
 }
 function transit(tram=false){
  return oval(0,1,112,6,'#0a1c2445')+wheel(-66,-6,12)+wheel(65,-6,12)+
   rect(-104,-68,208,61,tram?'#eb6448':'#ffb239',9)+rect(-104,-71,206,11,ivory,6)+rect(-103,-60,205,32,ink,3)+
   rep(9,i=>rect(-100+i*22,-57,19,25,glass,2)+p('M'+(-98+i*22)+'-56h12l-12 17Z','#aad1d443'))+rect(-102,-27,203,5,ivory)+
   rep(2,i=>g(rect(0,0,21,49,ink,2)+rect(2,2,7,32,glass)+rect(12,2,7,32,glass),i?51:-47,-56))+
   rect(93,-19,10,5,ivory)+rect(-104,-22,6,9,ruby)+
   (tram?line('M12-70L-16-91L20-107M3-107H37',ink,3):rect(0,-67,47,11,ink,2)+type('SCUOLA',24,-59,9,gold))
 }
 function sign(label,x,y,w=62,color='#16715a'){
  return g(rect(-3,-58,6,60,'#a8b6ad')+rect(-w/2,-90,w,38,ivory,4)+rect(2-w/2,-88,w-4,34,color,3)+type(label,0,-65,18,ivory),x,y)
 }
 function traffic(x,y,k=1){
  return g(rect(-3,-62,6,64,ink)+rect(-15,-126,30,78,dark,7)+[ruby,'#ffbb34','#48e7a3'].map((col,i)=>g(dot(0,0,9,still&&i===0?ruby:'#354442')+(still?'':fade(dot(0,0,18,col+'3b')+dot(0,0,9,col),['1;1;0;0;0;1;1','0;0;0;0;1;0;0','0;0;1;1;0;0;0'][i],8,0,'0;.24;.25;.72;.73;.92;1')),0,-112+i*24)).join(''),x,y,k)
 }
 function weather(snow){
  return rep(snow?34:49,i=>move(snow?dot(0,0,1.6+i%3*.65,'#ffffffcd'):line('M4-12L0 0','#d3faff98',1.5), (90+i*39%443)+' -10;'+(10+i*39%443)+' 248',snow?3.5+i%4*.43:.64+i%5*.045,-i*.287));
 }
 function crosswalk(x=355){
  return g(rep(6,i=>p('M'+(-5*i)+' '+9*i+'h70l-3 5h-71Z',ivory)),x,153)
 }
 function walk(jacket,child=false){
  const legs=angle=>turn(line('M0 0L0 16L4 25L10 25',ink,6),angle,1.05);
  return g(oval(0,27,17,3,'#00161944')+legs('26;-26;26')+legs('-26;26;-26')+rect(-9,-27,18,30,jacket,6)+rect(-12,-25,7,21,'#ad563a',3)+dot(1,-34,9,'#f1bc8a')+p('M-9-31Q-12-48 4-44L12-41V-37H1L-3-28Z',ink)+g(turn(line('M0 0L-1 16L6 19',jacket,6),'27;-27;27',1.05),0,-20),0,child?-21:-27,child?.76:1)
 }
 function cycle(){
  return g(rep(2,i=>dot(i*48,0,17,'#8dc1bf66')+line('M'+(i*48-17)+' 0a17 17 0 1 1 34 0a17 17 0 1 1 -34 0',ink,4))+
    line('M0 0L15-23L23 0H0M23 0L40-20H17M48 0L38-27H45',gold,4)+line('M19-50L12-28',ruby,15)+dot(28,-61,9,'#efc097')+p('M17-63Q23-79 41-65Z',gold)+line('M20-48L30-29L42-26','#f0a46b',5)+line('M12-28L30-18L23 1',ink,7),-25,-18)
 }
 function deer(){
  return g(oval(0,37,49,5,'#1b30384a')+[-24,-16,15,22].map((x,i)=>g(turn(line('M0 0L-7 17L4 34L9 34',i%2?'#78432e':'#ac6138',5),i%2?'40;-34;40':'-35;44;-35',.68),x,2)).join('')+
    oval(-3,-2,32,15,'#bf723f')+p('M-31-9L-45-21Q-41-6-34-4L-24 0Q-7 16 16 4L24 0L25 6Q10 19-17 11Z','#ffdba6')+
    p('M11-8Q18-13 28-35L40-31L29-1L19 7Z','#bf723f')+
    p('M24-38L15-50Q26-50 30-44Q44-48 48-38L60-34L58-28L35-29Z','#d58d54')+dot(42,-39,2,dark)+dot(58,-33,3,ink)+line('M35-43L32-55L21-67M31-56L36-70M28-59L17-62M31-43L20-54L6-57M19-54L16-63','#684631',3)+rep(6,i=>dot(-23+i*6,-6+i%2*4,1.75,'#ffe8b7')),0,-37)
 }
 function cow(){
   return g(oval(0,38,62,5,'#08263252')+[-34,-24,23,33].map((x,i)=>g(turn(line('M0 0V23L4 33',i%2?'#dcba90':ink,8)+rect(-2,29,12,6,ink,2),i%2?'18;-18;18':'-18;18;-18',1.35),x,2)).join('')+line('M-43-18Q-58-17-54 21',ink,3)+rect(-46,-23,90,45,'#fff5d5',18)+p('M-38-21Q-15-9-30 3Q-38 10-46-1V-8ZM-12-23Q-12 3 4 2Q16 3 15-23ZM31 19Q13 3 24-7H42V9Z',ink)+
    g(turn(p('M-11-8Q-28-13-24-18L-9-17Q-5-26 8-20L24-23L13-11L15 9H-10Z',ink)+p('M-6-18Q-1-7-3 8H5L6-18Z',ivory)+oval(3,10,15,8,'#ecab91')+dot(10,-6,2,'white')+p('M-12-15Q-22-22-17-30L-7-17M10-18L20-31L16-18Z',ivory)+line('M-13 4L-7 18',ruby,5)+dot(-7,21,5,gold),'5;-8;5',2),43,-15),0,-36)
 }
 function beam(){
   return fade(p('M54-20L270-35V22L54-16Z',use('beam')),'0.28;0.95;0.28',4);
 }
 function barrier(x,y,k=1){
  const arm=rect(-2,-6,133,11,'#fffae9',2)+rep(6,i=>rect(5+i*22,-6,10,11,ruby));
  return g(rect(-8,-11,16,56,ink,3)+turn(arm,'-66;0;0;-66;-66',9,0,'0;.18;.72;.9;1')+dot(0,0,9,'#51696a')+dot(0,0,4,ivory)+rect(-22,-45,44,21,ink,9)+rep(2,i=>dot(i*21-11,-35,7,ruby,a('opacity',i?'0.2;1;0.2':'1;0.2;1',1))),x,y,k);
 }
 function train(short=false){
  return rep(short?2:4,i=>g(rect(0,-70,153,67,ivory,8)+rect(0,-62,153,34,ink,4)+rep(6,j=>rect(5+j*25,-57,19,23,glass,3))+rect(0,-27,152,11,'#c94341')+rect(0,-8,158,8,ink)+wheel(22,-6,9)+wheel(130,-6,9),-155*(i+1),0))+p('M-3-69Q45-62 77-14Q81-4 72-3H-3Z',ivory)+p('M-1-63Q30-59 59-31H-2Z',glass)+p('M-3-27H62L73-16H-3Z',ruby)+rect(65,-16,10,5,gold)
 }
 function gate(track=true){
  return rect(0,140,480,12,'#405459')+line('M0 143H480',ivory,2)+move(g(train(),267,141,.78),'-362 0;-362 0;790 0;790 0',9,0,'0;.2;.68;1')+(track?barrier(251,156,.95):'');
 }
 function zebra(n){
  const foot=walk(n===25?'#e96143':gold,n!==31);
  return road(150,false)+crosswalk(346)+move(g(foot,370,172,1.04),'35 -29;18 -14;-20 33;-20 33;35 -29',8,0,'0;.15;.55;.76;1')
 }
 function tunnel(x){
  return g(p('M-69 0V-38A69 69 0 0 1 69-38V0Z',mid)+p('M-56 0V-38A56 56 0 0 1 56-38V0Z',ink)+p('M-44 0V-36A44 44 0 0 1 44-36V0Z',dark)+rep(4,i=>rect(-37+i*21,-48-i%2*4,5,4,sun)),x,153);
 }
 function post(x,y,label){
  return g(rect(-3,-90,6,93,ink)+dot(0,-83,27,ivory)+dot(0,-83,25,'#d03638')+dot(0,-83,19,ivory)+type(label,0,-77,17,ink),x,y)
 }
 function lightLoop(x){
  return g(fade(dot(0,0,29,'#ffe7a04d')+dot(0,0,13,'#fff2bb'),'0;1;.1;1;0;0',3),x,67)
 }
 function cab(){
  return rect(0,0,480,262,use('glass'))+g(vista('town'),100,16,.91)+p('M82 252V8L406 10Q448 13 475 77L480 135H460Q445 35 405 30H90Z',ink)+
    p('M114 167L465 136L480 159V252H0Z','#12353c')+p('M171 153L465 136L471 151L182 168Z','#749b9a')+line('M180 169L475 150','#d99c57',3)+
    rect(341,164,45,7,'#86a2a3',4);
 }
 function seat(x,y,k=1,child=false){
  let chair=p('M-59 0Q-66-21-46-27L14-32L30-109Q35-130 55-116Q67-107 53-61L36-1Z',use('leather'))+p('M-56-20Q-46-29 12-29L20-24Q-20-20-55-15ZM13-23L31-106Q33-116 41-115L24-22Z','#659699')+rect(-58,-11,92,14,ink,5)+line('M-43-14H5Q22-13 25-32L45-105','#e4b46e',2)+rect(39,-142,8,31,'#bed1ca')+rect(26,-149,36,33,ink,9);
  return g(chair+(child?g(p('M-58-19Q-20-2 15-30L4-81Q-12-114-34-91Q-45-83-37-64Z','#ffba4d')+p('M-51-23Q-32-37-30-67L-23-73L5-35Q-11-16-51-23Z',ink)+p('M-30-84Q-20-97-11-82L13-41L-2-36Z','#c9533d')+rect(-49,-26,49,10,gold,5)+line('M-38-31L-8-72',ivory,4),2,-6):''),x,y,k)
 }
 function openDoor(){
  return g(oval(-5,9,119,10,'#0e242866')+p('M-99-9L-99-36L-70-76Q-35-91 21-79L66-44L98-36L106-6H-97Z',use('paint'))+p('M-81-46L-63-72Q-32-81 17-74L55-44Z',glass)+rect(-24,-75,4,33,ink)+rect(-18,-45,71,37,ink)+rect(-91,-31,10,6,'#cb4639')+wheel(-64,-4,20)+wheel(68,-4,20)+
   '<g>'+p('M-18-7L-18-74L17-74L55-44L55-7Z','#e69733',a('d','M-18-7L-18-74L17-74L55-44L55-7Z;M-18-7L-18-74L17-74L55-44L55-7Z;M12 19L12-57L33-66L55-44L55-7Z;M12 19L12-57L33-66L55-44L55-7Z;M-18-7L-18-74L17-74L55-44L55-7Z',8,0,'0;.45;.63;.84;1'))+p('M-14-43V-70L16-70L48-43Z',glass,a('d','M-14-43V-70L16-70L48-43Z;M-14-43V-70L16-70L48-43Z;M15-27V-55L32-61L51-43Z;M15-27V-55L32-61L51-43Z;M-14-43V-70L16-70L48-43Z',8,0,'0;.45;.63;.84;1'))+'</g>',316,165,.95)
 }
 const route=(v,path,d=7,t=0)=>still?g(v,320,149):'<g><animateMotion rotate="auto" dur="'+d+'s" begin="'+t+'s" path="'+path+'" repeatCount="indefinite"/>'+v+'</g>';
 const sky=kind=>vista(kind);
 const carAt=(x,y,k=1,c,stop)=>g(car(c,stop),x,y,k);
 const paper=(x,y,r,col,word)=>g(rect(-36,-55,74,108,'#143a3d50',7)+rect(-38,-60,74,108,ivory,7)+rect(-29,-49,55,7,col,3)+type(word,-2,-18,16,ink)+rep(4,i=>rect(-28,1+i*10,i===3?34:52,3,'#93b7b2',1)),x,y,1,r);
 function page(){
  switch(n){
   case 1:return sky()+g(oval(0,61,126,11,'#103c3955')+turn(paper(-60,-3,-18,'#18a975','Aprire'),'-5;2;-5',4)+turn(paper(62,-4,16,'#e98144','Alcune'),'5;-2;5',4)+
    move(paper(0,-10,0,'#2c81b9','Sedile'),'0 7;0 -8;0 7',4)+p('M0 39Q-66 16-113 26L-107 63Q-37 52 0 73Q62 55 110 64L117 25Q59 18 0 39Z','#188470')+p('M0 39Q50 3 109 15L112 54Q40 52 0 71ZM0 39Q-54 9-107 14L-107 53Q-37 55 0 71Z',ivory)+line('M0 41V68','#bdd4b7',3),320,121);
   case 2:return sky('town')+road()+sign('A',225,145,37)+move(g(transit(),315,154,.91),'-270 0;-12 0;18 0;305 0',8,0,'0;.36;.65;1')+move(g(p('M-61 0L-74-35H-4L-1 0Z',ink)+rect(-74,-79,74,60,gold,6)+type('Aa',-37,-39,31,deep),425,149,.76),'0 0;0 -4;0 0',4);
   case 3:return sky()+road(163)+gate(false)+g(rect(-4,-112,8,110,ink)+rect(-27,-51,54,24,dark,8)+rep(2,i=>dot(i*25-12.5,-39,8,ruby,a('opacity',i?'.28;1;.28':'1;.28;1',1)))+[-33,33].map(r=>g(rect(-54,-8,108,16,'#cc3c32')+rect(-51,-5,102,10,ivory),0,-94,1,r)).join(''),425,157,.9);
   case 4:return sky('town')+road(155)+rect(181,166,209,46,'#769c9754',2)+line('M185 165V202H389V165',ivory,3)+sign('P',413,151,41,'#225bae')+
     move(carAt(306,180,1.13,'#f8b23b',true),'264 -21;66 -15;0 0;0 0;281 -19',8,0,'0;.2;.4;.7;1');
   case 5:return sky('coast')+road(159)+rep(5,i=>g(rect(-4,-21,8,24,ivory,2)+rect(-4,-19,8,7,ruby),64+i*88,157))+
     move(carAt(240,164,.74)+carAt(405,164,.74,'#5cadbd')+line('M289 128H355M295 123L287 128L295 133M349 123L357 128L349 133',ivory,3)+
        g(rect(-32,-12,64,24,ink,8)+type('m',0,6,17),322,110),'-50 0;30 0;-50 0',7);
   case 6:return sky('town')+road(150)+rep(5,i=>g(p('M-11 0L-3-32H3L10 0Z','#f47d33')+rect(-7,-16,14,7,ivory)+rect(-14,-3,28,5,ink),182+i*62,191))+
     g(rect(-69,-10,134,25,dark,11)+rep(5,i=>dot(-54+i*27,2,8,'#516e6f'))+rect(-64,-34,110,22,gold,4)+rect(-27,-72,54,46,'#f5aa3c',6)+rect(-20,-67,40,28,glass,4)+
       turn(line('M19-24L73-91L111-25',ink,18)+line('M19-24L73-91L111-25','#fba830',13)+dot(72,-90,7,ink)+p('M99-32L128-27L109 4L82 2Q110-13 99-32Z','#d58d2c'),'-20 20 -24;9 20 -24;9 20 -24;-20 20 -24',5)+dot(-12,-79,5,gold,a('opacity','1;.3;1',1)),302,144);
   case 7:return sky('town')+road(138,false)+p('M245 243L308 137H339L379 243Z','#9cad9d')+
     move(carAt(236,161,.86,'#fcaf41'),'-125 0;2 0;6 0;-125 0',9)+
     g(rect(-8,-64,16,64,ink)+p('M-46-12L0-56L46-12V8H-46Z',ruby)+line('M-42-5L0-44L42-5M-26 5L0-18L26 5',ivory,8)+dot(0,-75,40,ivory)+dot(0,-75,37,'#2362ae')+
      move(line('M-15-90L14-61M-6-61H14V-81',ivory,9),'-2 -2;4 4;-2 -2',2),347,182);
   case 8:return sky('town')+p('M260 118H378L526 252H42Z',use('road'))+
     rep(2,i=>line('M'+(303+i*38)+' 120L'+(226+i*160)+' 246',ivory,2.4))+
     rep(3,i=>g(fade(line('M0 0V-29L'+(i-1)*21+' -45M'+((i-1)*21-8)+' -35L'+(i-1)*21+' -45L'+((i-1)*21+8)+' -35',ivory,4),'0.3;1;.3',3,-i*.7),219+i*92,193))+traffic(434,135,.79);
   case 9:return sky('coast')+road(141,false)+rect(0,141,480,22,'#adc7a9')+rect(0,163,480,49,'#ac6152')+rect(0,163,480,3,ivory)+
      move(g(walk(gold),402,151,.9),'21 0;-33 0;21 0',8)+move(g(cycle(),292,193,1.1),'-148 0;236 0',5.9)+
      g(rect(-3,-74,6,76,ink)+dot(0,-71,27,ivory)+dot(0,-71,24,'#2665a9')+rep(2,i=>line('M'+(-17+i*21)+'-66a7 7 0 1 1 14 0a7 7 0 1 1 -14 0',ivory,2))+line('M-10-66L-3-78L0-66H-10M0-66L7-77H-3M11-66L6-81H11',ivory,2),220,155,.94);
   case 10:{
     const hills='M34 166C133 171 170 81 255 118S342 195 441 140L535 111';
     return sky()+line(hills,ivory,28)+line(hills,ink,23)+'<path d="'+hills+'" fill="none" stroke="#fff1ce" stroke-width="2.4" stroke-dasharray="14 12"/>'+
       route(carAt(0,-13,.72),hills,6,-1.7)
   }
   case 11:return sky()+p('M164 252C182 134 439 155 277 105C481 149 265 165 415 252Z',ivory)+p('M189 252C188 137 456 157 277 105C471 150 248 163 384 252Z',use('road'))+
      rep(3,i=>g(rect(-3,0,6,45,ink)+rect(-21,-18,42,38,dark,3)+fade(line('M10-11L-6 0L10 12',ivory,8),'1;.32;1',2,-i*.46),435-i*43,108-i*9,1-i*.12));
   case 12:return sky('coast')+road(185)+rect(270,127,11,54,ink)+rect(237,124,80,7,deep)+g(rect(0,0,53,98,ivory,3)+rep(5,i=>rect(6,9+i*16,40,6,mid)),405,87,.82)+
      move(g(p('M-84-5L-90-21H-77L-61-8H55Q72-6 82 2L83 6Q65 13-27 12L-70 8Z',ivory)+p('M-26-8L-54-43H-37L21-8ZM-31 7L-48 40H-30L22 7Z','#d0e7e2')+p('M-90-21L-78-21L-62-8L-84-5Z',ruby)+
         rep(9,i=>dot(-44+i*10,1,2.15,ink))+p('M59-5L74 0H54Z',ink)+rect(-13,15,28,10,deep,5),315,73,.89,-12),'-321 74;-56 16;14 -2;262 -69',7,0,'0;.28;.62;1');
   case 13:return sky()+road()+move(g(lorry(rect(-93,-70,120,49,deep,5)+rep(6,i=>rect(-99,-63+i*7,110,6,'#ca9354',2))+rect(-119,-45,35,35,ivory)+rep(3,i=>p('M-119 '+(-36+i*11)+'l9-9h8l-17 17Z',ruby))+line('M-58-64V-24M-4-64V-24',gold,5)),315,163,1.1),'-352 0;-45 0;28 0;307 0',8);
   case 14:return sky()+road(156)+tunnel(422)+move(carAt(263,156,.68,'#ff985a'),'-78 0;98 0;240 0',6)+sign('A25',237,142,71);
   case 15:return sky('town')+p('M156 246L275 116H338L492 249Z',use('road'))+line('M295 248Q278 170 491 117',ivory,56)+line('M295 248Q278 170 491 117','#304956',49)+
      g(rect(-4,-18,8,64,ink)+rect(-49,-55,98,58,'#147556',7)+line('M-33-10V-44M-43-34L-33-44L-23-34M-8-11L28-43H14M28-43V-29',ivory,4)+type('A',27,-10,13),343,98)+route(carAt(0,-9,.63),'M297 245Q274 172 529 109',6,-1.2);
   case 16:return sky('town')+road(156,false)+crosswalk(324)+traffic(429,151,.94)+move(carAt(244,161,.99,'#f49b4c',true),'-255 0;0 0;0 0;301 0;301 0',8,0,'0;.14;.28;.68;1');

   case 18:return sky()+road(158)+gate(false)+g(rect(-4,-105,8,105,ink)+p('M0-127L-52-38H52Z',ruby)+p('M0-108L-35-47H35Z',ivory)+p('M-25-57H23V-53H-25ZM-17-62V-77H-10V-70H2V-87H13V-68H19V-63Z',ink)+rep(3,i=>dot(-12+i*11,-61,4,ink)),414,174);
   case 19:return sky()+p('M490 2L447 48L442 83L412 99L383 153H490Z','#85715e')+p('M445 56L470 20L467 76L420 123Z','#b69a76')+road(155)+
    rep(6,i=>move(turn(p('M-7 0L-3-7L5-6L9 3L0 8Z','#76614d'),'0;210',2), '451 66;398 137;374 163;351 144;331 170;328 170',4,-i*.45,'0;.2;.35;.45;.65;1'))+carAt(230,166,.84,'#ee9450',true);
   case 20:return sky()+road(156)+move(g(cow(),365,165,.85),'-233 0;-16 0;22 0;207 0',11)+move(g(deer(),290,192,.87),'-255 0;-50 -14;0 2;88 -21;150 0;282 -13',5.8,-1.1);
   case 21:return sky()+road(164)+g(rect(-3,-111,6,109,ink)+g(turn(p('M0-21L129-9V9L0 21Z',ivory)+rep(3,i=>p('M'+i*44+' '+(-21+i*4)+'l22 2v'+(38-i*8)+'l-22 2Z',ruby)),'-11;5;-16;8;-11',3.3),0,-102),263,164)+move(carAt(322,176,.85,'#d24443'),'-190 0;202 0',8)+weather(true);
   case 22:return sky('town')+road(157)+rep(7,i=>oval(165+i*55,169+i%2*13,33,3,'#accfd54a'))+
     move(carAt(327,164,1.22,'#eca033',true),'-264 0;-8 0;9 0;12 0;254 0',6,0,'0;.27;.36;.68;1')+weather(false);
   case 23:return sky()+road(158)+rep(4,i=>g(rect(0,-99,4,117,ink)+line('M1-99H-26V-93',ink,4)+dot(-26,-91,5,ivory)+dot(-26,-91,43,use('glow')),130+i*106,139,.81))+
    move(g(car('#50849b')+beam(),259,156,.85),'-242 0;292 0',7,-2)+move(g(car('#e67e53')+beam(),411,191,'-1.08 1.08'),'214 0;-409 0',6,-1.3);
   case 24:return sky()+tree(247,157,1.7,1)+road(164)+move(g(deer(),330,166,1.16),'-220 0;-110 -18;-55 -2;10 -31;65 0;127 -19;227 -3',5.1,-.9)+tree(179,190,1.98,1);
   case 25:return sky('town')+zebra(25)+g(transit(),204,158,.84)+g(walk('#f47943',true),305,149,.86);
   case 26:return sky('town')+road()+rect(0,164,480,3,'#938c7c')+rect(0,179,480,3,'#bab5a7')+line('M40 43H493M220 43V7M426 43V1',ink,2)+move(g(transit(true),310,164,1.13),'-374 0;-65 0;34 0;310 0;310 0',8,0,'0;.34;.49;.72;1')+traffic(443,171,.81);
   case 27:return sky()+road(154,false)+gate()+rep(5,i=>move(oval(130+i*85,193-i%2*16,40,4,'#b5e3ef78'),'-4 -2;4 1;-4 -2',3))+weather(false);
   case 28:return sky('town')+road(151,false)+crosswalk(389)+move(g(lorry(),280,162,1.12),'-204 0;0 0;0 0;274 0',10,0,'0;.32;.73;1')+move(g(walk(gold),402,175),'20 -26;20 -26;-13 45;-13 45',10,0,'0;.34;.72;1');
   case 29:return sky('town')+road(150)+move(g(car('#ffc237')+rect(-12,-54,23,10,ivory,2)+type('TAXI',0,-46,8,ink),263,169),'-178 0;287 0',7,-2)+g(rect(-4,-81,8,83,ink)+rect(-43,-129,86,99,ivory,4)+type('ZTL',0,-103,21,ink)+dot(0,-68,27,'#c63c37')+dot(0,-68,19,'#fff'),414,152,.91)+lightLoop(414);
   case 30:return sky('town')+road(167)+g(lorry(rep(3,i=>g(rect(0,0,37,42,'#e1a961',2)+rect(14,0,8,42,'#fce5a0')+rect(5,25,11,8,'#fff3cd'),i*37-86,-62))+
      fade(line('M-76-60L-10-21M-10-60L-76-21','#b54731',5)+rect(-49,-45,10,9,ink,2),'0;1;1;1;0',5)),306,166,1.48);
   case 31:return sky('town')+zebra(31)+carAt(225,159,1.05,'#e9b231')+g(rect(0,-9,74,16,'#a8b7ac')+p('M0-9H54L73 7H-22Z',ivory),393,147)+g(rect(-3,-60,6,61,ink)+rect(-27,-103,54,54,'#2f77a3',4)+p('M-22-56L0-97L22-56Z',ivory)+dot(1,-80,3,ink)+line('M-2-75L-4-68L-11-62M-1-76L2-67L8-61M-8-72L-2-76L6-73',ink,3),423,140);
   case 32:return sky('coast')+road(156)+rep(3,i=>g(rect(0,0,5,40,ink),140+i*144,124))+rect(0,130,480,7,deep)+post(412,145,'130')+
      move(carAt(214,157,.67,'#dd6543'),'-220 0;362 0',4.9,-1)+move(carAt(356,192,.95),'-298 0;220 0',7,-2);
   case 33:return sky('town')+road(147)+openDoor()+move(g(cycle(),304,193,1.12),'-209 0;267 0;267 0',8,0,'0;.42;1');
   case 34:return sky('town')+road(150)+g(walk('#de6242'),407,146,.92)+openDoor()+
     move(carAt(315,208,1.1,'#418991'),'-293 0;264 0;264 0',8,0,'0;.41;1');
   case 35:return sky('country')+road(162,false)+g(rect(-125,-6,247,22,deep,3)+rect(-120,-8,237,8,gold,2)+rep(8,i=>p('M'+(-120+i*30)+' 0l8-8h14l-8 8Z',dark)),
       309,178)+move(g(lorry(),304,164,1.3),'-186 0;0 0;0 0;284 0',9,0,'0;.25;.75;1')+
       g(rect(-42,-17,84,34,ink,10)+type('2,5 t',0,8,23,ivory)+dot(0,0,27,'#feffcf33',a('opacity','0;1;0',2)),355,46);
   case 36:return sky('country')+road(141,false)+p('M0 184H480V192H0Z',ivory)+move(g(lorry(),267,150,.86),'-180 0;322 0',8,-1.8)+
    g(rect(-40,-4,80,7,ink,3)+line('M-38-1L0-69L38-1Z',ivory,15)+line('M-38-1L0-69L38-1Z','#df3a31',10)+fade(line('M-15-46L-3-65','#fff5c3',4),'0;1;0;0',3),399,189,.86);
   case 37:return cab()+move(seat(315,194,1.07),'23 0;0 0;-13 0;23 0',6)+rect(231,195,170,7,ink)+
      g(rect(-55,-20,110,48,ink,12)+rect(-49,-15,98,36,glass,8)+move(line('M-35 16L-12-10M-22 16L-2-10','#fff8e076',6),'0 0;34 0;0 0',5),391,51,.84,-5);
   case 38:return cab()+seat(338,196,1.05,true)+g(rect(-46,-16,92,34,'#103b43',8)+type('AIRBAG',0,-2,13,ivory)+type('OFF',0,12,13,gold)+dot(-36,6,4,gold,a('opacity','.35;1;.35',2)),222,66,.94)+fade(line('M319 124Q351 146 363 180',gold,5)+dot(363,180,6,'#fa7849'),'0;.3;1;1;.3;0',5);
  }
  return '';
 }
 const art='<svg class="art" viewBox="0 0 480 252" aria-hidden="true" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">'+defs+page()+'</svg>';
 return art.replace(/(url\(#|id=")([a-z]+)(?=[")])/g,'$1'+uid+'-$2');
}

const view = `<style>:host{--ink:#103631;--green:#006954;--line:#d5e4df;--paper:#fff;--mist:#eaf4f1;--shadow:0 12px 40px #0633240c,0 2px 6px #032c2006}
*{box-sizing:border-box}
#book{margin:0;padding:0;border:0;position:fixed;inset:0;width:100%;height:100%;height:100dvh;max-width:none;max-height:none;overscroll-behavior:contain;color-scheme:light;color:var(--ink);font:500 16px/1.35 TmmSheetExo,Arial,sans-serif;background:#eff5f3;overflow-x:clip}
[lang=bn]{font:600 1.1em/1.35 TmmSheetBn,sans-serif}
h1,h2,h3,p,figure{margin:0}
button,summary,input{font:inherit;color:inherit}
button,summary{cursor:pointer;touch-action:manipulation;border:0;background:none;padding:0}
button{display:flex;align-items:center;justify-content:center;gap:7px;min-height:42px}
button,input,summary{-webkit-tap-highlight-color:transparent}
button:focus-visible,summary:focus-visible,input:focus-visible{outline:3px solid #3c7fce;outline-offset:1px}
button:active{scale:.98}
button:disabled{opacity:.34;cursor:default}
[hidden]{display:none!important}
svg.ui{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
.wrap{width:min(1060px,96vw);margin:auto}
.brand{display:flex;align-items:center;gap:11px;padding:17px 0 15px}
.brand img{width:34px;height:34px}
.brand h1{font-size:26px;letter-spacing:-.7px;font-weight:760}
.brand [lang=bn]{font-size:22px;border-left:1px solid #afc8c0;padding:3px 0 0 12px;color:#3f6b61}
.brand .stamp{margin-left:auto;font:20px TmmSheetBrand;letter-spacing:1.5px}
.layout{display:grid;grid-template-columns:322px minmax(0,1fr);align-items:start;gap:32px;padding-bottom:34px}
#drawer{border-radius:22px;border:1px solid var(--line);background:#fff;max-height:calc(100dvh - 98px);display:flex;flex-direction:column;overflow:hidden;position:sticky;top:16px;box-shadow:var(--shadow)}
.drawer-top{padding:16px 15px 11px;border-bottom:1px solid var(--line)}
.drawer-title{display:flex;align-items:center;margin-bottom:12px;justify-content:space-between}
.drawer-top h2{font-size:19px;letter-spacing:-.35px}
#drawer-close{display:none}
.search{display:flex;align-items:center;gap:9px;padding:0 11px;height:42px;background:#f3f8f6;border-radius:12px;color:#51786f}
input{background:none;font-size:15px;min-width:0;width:100%;border:0}
input::placeholder{color:#587870}
#links{overflow-y:auto;scrollbar-width:thin;scrollbar-color:#abc7be transparent; overscroll-behavior:contain;padding:7px}
#links button{position:relative;border-radius:12px;padding:9px 10px 9px 8px;display:grid;grid-template-columns:26px 1fr 66px;width:100%;min-height:66px;text-align:left;gap:9px}
#links button+button{margin-top:3px}
#links button[aria-current=true]{background:#e2f4eb;color:#005340;box-shadow:inset 0 0 0 1px #acd8c9}
#links b{font-size:15px;line-height:1.16;font-weight:720;display:block}
#links small{display:block;color:#546e68;font-size:12px;line-height:1.25;margin-top:3px}
#links .no{font-size:14px;font-weight:680;letter-spacing:.3px;color:#648579}
#links button[aria-current=true] .no{color:var(--green)}
#links img{width:66px;height:46px;object-fit:cover;object-position:86% 50%;border-radius:9px;background:#d9ece7}
#links .dawnThumb{display:block;width:66px;height:46px;overflow:hidden;border-radius:9px}
#links .dawnThumb img{width:218px;height:auto;transform:translateX(-149px);border-radius:0}
#links p{padding:16px}
#stage{min-width:0;max-width:664px}
.toolbar{background:#fffffffa;box-shadow:var(--shadow);border:1px solid var(--line);border-radius:18px;padding:6px;min-height:56px;display:flex;gap:5px;align-items:center;position:sticky;top:7px;z-index:5;margin-bottom:14px}
.toolbar button,#drawer-close,#original button{border-radius:12px;font-size:14px;font-weight:650;min-width:42px;white-space:nowrap}
#prev,#next{background:#e7f2ef;color:#006653}
#next{background:#075e4e;color:white}
#counter{gap:7px;padding:0 9px;min-width:108px;font-size:15px}
#counter span{font-variant-numeric:tabular-nums}
#counter .ui{width:19px}
#originalBtn{margin-left:auto;padding:0 9px}
#replay,#motion{color:var(--green);background:#f1f7f4;padding:0 10px}
#motion[aria-pressed=false]{background:#e5ebe9;color:#52675f}
#stage article{position:relative;container-type:inline-size;border-radius:24px;background:white;box-shadow:0 12px 36px #0234260d,0 1px 5px #002c2612}
#hero{isolation:isolate;color:white;position:relative;height:34cqw;background:#103f38;border-radius:inherit;border-bottom-left-radius:0;border-bottom-right-radius:0;overflow:hidden;display:flex;align-items:center;padding:0 0 5cqw 5cqw}
#hero .art{position:absolute;right:0;top:0;width:65%;height:100%;mask-image:linear-gradient(to right,transparent 9%,#0001 15%,#000a 33%,#000 46%);pointer-events:none}
#hero::after{content:'';position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,transparent 49%,#bcebdd08 55%,#c9efe419 61%,#d2f3e834 66%,#ddf6ee64 72%,#eaf9f492 77%,#f3fbf9bc 83%,#f9fdfcde 89%,#fdfffef8 96%,white)}
.names{position:relative;z-index:1;max-width:49cqw;padding-bottom:1cqw;text-shadow:0 1px 8px #0632296b}
.names h2{font-size:5.35cqw;line-height:1.01;font-weight:750;letter-spacing:-.13cqw;text-wrap:balance}
.names [lang=bn]{display:block;color:#c1f1df;margin-top:1.3cqw;font-size:3.85cqw;line-height:1.12;text-wrap:balance}
.names.long h2{font-size:4.7cqw}
.names.long [lang=bn]{font-size:3.36cqw}
.rowlist{padding:0 4cqw 1cqw}
details{scroll-margin-top:76px;border-bottom:1px solid #dfebe7}
details:last-child{border-bottom:0}
summary{display:flex;align-items:center;gap:3.3cqw;min-height:22cqw;padding:3.2cqw .6cqw;list-style:none;border-radius:7px;text-align:left}
summary::-webkit-details-marker{display:none}
.sign{display:block;width:15cqw;max-height:16cqw;object-fit:contain;flex:none}
.copy{display:block;flex:1;min-width:0}
.rowtitle{display:block;color:#122f32;font-weight:740;font-size:clamp(17px,4.22cqw,24px);letter-spacing:-.07cqw;line-height:1.14;margin-bottom:1.1cqw}
.verdict{display:flex;align-items:flex-start;gap:1.36cqw;font-size:clamp(14px,3.55cqw,19px);color:#10634e;line-height:1.27;font-weight:550}
.verdict+.verdict{margin-top:1.05cqw}
.verdict img,.foot img{width:3.4cqw;height:3.4cqw;min-width:13px;min-height:13px;object-fit:contain;margin-top:.48cqw;flex:none}
.verdict.nope{color:#b6293b}
summary .ui{margin-left:auto;color:#527b6f;width:17px;height:17px}
details[open] summary .ui{transform:rotate(180deg)}
details[open] .sign{cursor:zoom-in}
.note{display:block;font:600 clamp(17px,3.75cqw,21px)/1.4 TmmSheetBn,sans-serif;color:#285d50;background:#ecf6f1;margin:-.45cqw 0 3cqw;padding:2.8cqw 3.1cqw;border-radius:12px}
.note .verdict{font-family:TmmSheetExo,sans-serif;margin:1.5cqw 0}
.note .sign{margin:0 auto 2cqw;max-height:30cqw;width:28cqw}
[lang=bn].meaning{font-size:clamp(17px,3.85cqw,21px);line-height:1.26;display:block;color:#365f55}
.note [lang=bn]{display:block;font-size:inherit}
.note .translation+.verdict{border-top:1px solid #c9ded6;padding-top:2cqw;margin-top:2cqw}
.note .translation{color:#234b41}
.term summary{padding:2.25cqw .5cqw;min-height:14cqw;gap:2cqw}
.term .rowtitle{margin:0;flex:1;text-transform:capitalize}
.term .meaning{flex:1}
.sentence summary{min-height:17cqw;gap:2.2cqw;padding-block:3.6cqw}
.sentence .verdict{font-size:clamp(15px,3.82cqw,21px);line-height:1.4;color:#163d34}
.sentence .verdict img{margin-top:.9cqw}
mark{color:#00634d;background:linear-gradient(transparent 62%,#ffe4a0 62%);font-weight:760}
.foot{display:flex;align-items:center;padding:3.3cqw 4cqw;gap:1.18cqw;font-size:clamp(11px,3.04cqw,17px);font-weight:650;color:#204b44;background:#eff7f4;border-radius:0 0 24px 24px}
.foot img{margin:0;min-width:10px;min-height:10px}
.foot [lang=bn]{margin-right:1.7cqw;padding-top:.45cqw}
.foot b{font:3.08cqw TmmSheetBrand;letter-spacing:.13cqw;margin-left:auto}
.foot em{font-size:3.35cqw;font-weight:750;color:#13735b;margin-left:.86cqw}
#paper>img{display:block;width:100%;border-radius:inherit}
#original{border:0;padding:0;background:transparent;max-height:96dvh;max-width:97vw;color:var(--ink)}
#original::backdrop,#veil{background:#062923ad;backdrop-filter:blur(6px)}
#original nav{display:flex;justify-content:space-between;align-items:center;padding:4px 8px;position:sticky;top:0;z-index:1;background:#fff;border-radius:17px 17px 0 0;gap:10px}
#original nav strong{margin-right:auto;margin-left:8px}
#sourceBox{max-height:calc(94dvh - 52px);overflow:auto;border-radius:0 0 17px 17px;background:#fff}
#source{display:block;width:min(91vw,59dvh);height:auto;margin:auto}
#sourceBox.zoom #source{width:1072px;max-width:none}
#original button{padding-inline:7px}
#veil{position:fixed;inset:0;z-index:9}
#hint{font-size:14px;color:#48685f;text-align:center;display:flex;align-items:center;justify-content:center;gap:7px;padding:15px 0}
#hint svg{width:16px}
@media (hover:hover){button:hover:not(:disabled),summary:hover{background-color:#edf6f3}#next:hover:not(:disabled){background:#054737}}
@media(max-width:890px){
 .wrap{width:min(640px,95vw)}
 .layout{display:block}
 #drawer{display:none}#drawer.open{display:flex;position:fixed;inset:auto 0 0;max-height:85dvh;margin:0 auto;z-index:10;border-radius:24px 24px 0 0;width:min(100%,520px);padding-bottom:env(safe-area-inset-bottom)}
 #drawer-close{display:flex;background:#f1f7f4}
 .drawer-top{padding:10px 16px}
 .drawer-title{margin-bottom:5px}
 .brand .stamp{display:none}
}
@media(max-width:560px){
 .wrap{width:94%}
 .brand{gap:9px;padding:12px 0}
 .brand h1{font-size:clamp(18px,5.55vw,24px)}
 .brand img{width:26px;height:26px}
 .brand [lang=bn]{font-size:clamp(15px,4.7vw,21px);padding-left:9px}
 .toolbar{padding:4px;gap:2px;top:4px;border-radius:16px;margin-bottom:10px}
 #stage article{border-radius:18px}
 .toolbar .label{display:none}
 .toolbar button,#counter,#originalBtn,#motion,#replay{min-width:38px;min-height:40px;padding:0 8px}
 #counter{gap:5px;font-size:14px;min-width:103px;padding:0 4px}
 #counter span{white-space:nowrap}
 .foot{border-radius:0 0 18px 18px}
}
@media(max-width:365px){
 #counter{font-size:13px;gap:2px}
 #counter .ui{width:15px}
 .toolbar button,#originalBtn,#motion,#replay{min-width:34px;padding:0 6px}
 .rowtitle{font-size:16px}
 .foot{font-size:10px}
}

#book::backdrop{background:#eff5f3}
#book{padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}
#exit{margin-left:auto;border-radius:50%;min-width:40px;background:#fff;border:1px solid var(--line);color:var(--green)}
.brand .stamp{margin-left:auto}
@media(min-width:891px){#exit{margin-left:5px}}
@media(max-width:365px){.brand h1{font-size:16px}.brand [lang=bn]{font-size:14px;padding-left:6px}.brand{gap:6px}}
#originMessage{padding:18px;text-align:center;max-width:86vw;background:white}
#retry{margin:auto;padding:6px 12px;color:var(--green);font-weight:700}
#book #paper{isolation:isolate}
.toolbar{top:max(5px,env(safe-area-inset-top))}
#book .brand{position:relative}
#stage [aria-disabled=true]{opacity:.5}
</style><dialog id="book" aria-label="Impara parole"><main class="wrap">
<header class="brand"><img src="/icons/impara-parole.png" alt=""><h1>Impara parole</h1><span lang="bn">শব্দার্থ শিখুন</span><span class="stamp">TMM Bangla Patente</span><button id="exit" title="Chiudi schede" aria-label="Chiudi schede" data-icon="close" autofocus></button></header>
<div class="layout">
<div id="veil" hidden></div>
<aside id="drawer" aria-label="Indice">
<div class="drawer-top"><div class="drawer-title"><h2>Schede del docente</h2><button id="drawer-close" aria-label="Chiudi indice" data-icon="close"></button></div><label class="search" data-icon="search"><input id="query" type="search" aria-label="Cerca nelle schede" placeholder="Cerca per numero o parola" autocomplete="off"></label></div>
<nav id="links" aria-label="Seleziona scheda"></nav>
</aside>
<section id="stage">
<nav class="toolbar" aria-label="Sfoglia le schede">
<button id="prev" title="Scheda precedente" aria-label="Scheda precedente" data-icon="prev"></button>
<button id="counter" aria-label="Apri indice" aria-controls="drawer" data-icon="list"><span></span></button>
<button id="next" title="Scheda successiva" aria-label="Scheda successiva" data-icon="next"></button>
<button id="originalBtn" aria-label="Pagina originale" title="Pagina originale" data-icon="source"><span class="label">Originale</span></button>
<button id="replay" aria-label="Rivedi animazione" title="Rivedi animazione" data-icon="again"><span class="label">Rivedi</span></button>
<button id="motion" title="Animazioni" aria-label="Animazioni"></button>
</nav>
<article id="paper" aria-label="Scheda"></article><div id="hint" data-icon="hand"><span></span></div>
</section>
</div></main>
<dialog id="original" aria-labelledby="originTitle"><nav><strong id="originTitle">Pagina originale</strong><button id="zoom" data-icon="zoom">Zoom</button><button id="close" aria-label="Chiudi" data-icon="close"></button></nav><div id="sourceBox"><div id="originMessage" role="status" hidden><span></span><button id="retry" hidden>Riprova</button></div><img id="source" alt=""></div></dialog>
</dialog>`;

// Only the artwork and controls are static. All lesson data belongs to the
// current reader session and disappears when it closes.
export function openSheets({data,first,showWordDawn,fetchSheet,close,signal}) {
 const host = document.createElement('div');
 host.setAttribute('data-tmm-sheets','');
 const root = host.attachShadow({mode:'open'});
 root.innerHTML = view;
 const $=id=>root.getElementById(id);
 const book=$('book');
 const {sheets,figures}=data;
 const yes='/icons/topic-vero.webp',no='/icons/topic-falso.webp';
 const asWebp = encoded => 'data:image/webp;base64,'+encoded;
 const originals = {17: asWebp(data.dawn)};
 if (!Array.isArray(sheets)||sheets.length!==38||!data.dawn||!figures) throw Error('missing_sheets');
 for (const [i,s] of sheets.entries()) {
  if(s.page!==i+1) throw Error('invalid_sheets');
 }
 for(const figure of Object.values(figures)){
  if(!/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(figure.src))throw Error('invalid_figure');
 }
 const motionAllowed = () => !reduce.matches && window.MagicQuizPreferences?.enabled('animations')!==false;
 const ui={
  close:'M5 5L19 19M5 19L19 5',prev:'M14 5L7 12L14 19M7 12H20',next:'M10 5L17 12L10 19M4 12H17',
  list:'M4 5H5M4 12H5M4 19H5M10 5H21M10 12H21M10 19H21',
  again:'M5 9Q9-1 18 5C25 12 17 24 8 20Q5 19 4 16M4 4V10H10M10 9L15 12L10 15Z',
  source:'M5 3H14L20 9V21H5ZM14 3V9H20M8 13H16M8 17H14',
  pause:'M8 5V19M16 5V19',play:'M6 3L20 12L6 21Z',
  search:'M18 10A7.6 7.6 0 1 1 2.8 10A7.6 7.6 0 1 1 18 10M16 16L22 22',
  down:'M5 9L12 16L19 9',zoom:'M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M10 6V14M6 10H14M15 15L22 22',
  hand:'M9 13V4C9 1 13 1 13 4V10Q16 8 17 11Q21 10 21 14L20 19Q20 22 17 22H12Q9 22 5 16L3 13Q3 10 6 11L9 14M5 8Q3 5 6 2M17 2Q20 5 18 8'
 };
 const ico=name=>'<svg class="ui" aria-hidden="true" viewBox="0 0 24 24"><path d="'+ui[name]+'"/></svg>';
 root.querySelectorAll('[data-icon]').forEach(e=>e.insertAdjacentHTML('afterbegin',ico(e.dataset.icon)));

 const safe=s=>String(s||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const num=n=>String(n).padStart(2,'0');
 const compact=matchMedia('(max-width:890px)'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let current=1,active=motionAllowed(),dispose=null;
 const icon=(ok)=>'<img src="'+(ok?yes:no)+'" alt="'+(ok?'Vero':'Falso')+'">';
 const footer='<footer class="foot">'+icon(true)+' Vero <span lang="bn">সত্য</span>'+icon(false)+' Falso <span lang="bn">মিথ্যা</span><b>TMM Bangla Patente</b><em>Pial Sir</em></footer>';
 function ink(s,term){
  if(!term||!/^[a-zà-ÿ ]+$/i.test(term))return safe(s);
  return safe(s).replace(new RegExp('(^|[^a-zA-Z])('+term+')(?=[^a-zA-Z]|$)','gi'),'$1<mark>$2</mark>');
 }
 function sign(n){
  return Number.isSafeInteger(n)&&figures[n]?'<img class="sign" data-figure="'+n+'" alt="'+safe(figures[n].name)+'" src="'+figures[n].src+'">':'';
 }
 function verdict(ex,term){
  return '<span class="verdict'+(ex.v?'':' nope')+'">'+icon(ex.v)+'<span>'+ink(ex.it,term)+'</span></span>';
 }
 function detail(summary,note,cls=''){
  return '<details class="'+cls+'"><summary>'+summary+ico('down')+'</summary><div class="note">'+note+'</div></details>';
 }
 const translation=ex=>'<span class="translation" lang="bn">'+safe(ex.bn)+'</span>';
 function content(s){
  if(s.words)return s.words.map(w=>detail('<span class="rowtitle">'+safe(w.word)+'</span><span class="meaning" lang="bn">'+safe(w.meaning)+'</span>',w.examples.map(ex=>sign(ex.n)+verdict(ex,w.word)+translation(ex)).join(''),'term')).join('');
  if(s.examples)return s.examples.map(ex=>detail(sign(ex.n)+verdict(ex,ex.focus||s.term),translation(ex),'sentence')).join('');
  return s.entries.map(ent=>detail(sign(ent.n)+'<span class="copy"><span class="rowtitle">'+safe(ent.it)+'</span>'+ent.examples.map(ex=>verdict({v:ex.v,it:ex.cue})).join('')+'</span>','<span lang="bn">'+safe(ent.bn)+'</span>'+ent.examples.map(ex=>verdict(ex)+translation(ex)).join(''))).join('');
 }
 function drawHeader(){
  dispose?.();dispose=null;
  const imgMode=current===17;
  active=active && motionAllowed();
  $('replay').disabled=$('motion').disabled=!motionAllowed();
  if(imgMode){
   if(active&&!reduce.matches) dispose=showWordDawn($('paper'),book);
  }else{
   const header=$('hero');
   header.querySelector('svg')?.remove();
   header.insertAdjacentHTML('afterbegin',illustration(current,!active));
   const scene=header.querySelector('svg');
   // Start close to the principal motion so it is in view even during a quick swipe.
   if(active)scene.setCurrentTime?.(({2:2,3:1.15,4:1.4,9:1.4,12:1.48,13:2,15:1.2,16:.8,18:1.4,19:1.2,20:1.65,21:2,22:1.05,24:1,26:1.86,27:1.22,28:1.85,29:1.5,33:.54,34:.45,35:1.85})[current]||0);
   if(active&&document.hidden)scene.pauseAnimations();
  }
  $('motion').innerHTML=ico(active?'pause':'play');
  $('motion').setAttribute('aria-pressed',String(active));
  $('motion').title=active?'Disattiva animazioni':'Attiva animazioni';
  $('motion').setAttribute('aria-label',$('motion').title);
 }
 function centerLink(){
  const link=$('links').querySelector('[aria-current=true]');
  if(!link||link.hidden)return;
  const box=$('links').getBoundingClientRect(),r=link.getBoundingClientRect();
  if(r.top<box.top||r.bottom>box.bottom)$('links').scrollTop+=r.top-box.top-(box.height-r.height)/2;
 }
 function openSheet(n){
  if(signal.aborted||!Number.isInteger(n)||n<1||n>38)return;
  dispose?.();dispose=null;
  current=n;
  const s=sheets[n-1];
  $('counter').querySelector('span').textContent='Scheda '+num(n);
  $('prev').disabled=n===1;$('next').disabled=n===38;
  $('paper').setAttribute('aria-label',num(n)+' · '+s.it+' · '+s.note);
  $('paper').innerHTML=n===17?'<img src="'+safe(originals[n])+'" width="960" height="1510" style="height:auto" alt="Assistenza e divieti. SOS, Catene da neve, ALT Polizia, ALT Stazione e ALT Dogana.">':
  '<header id="hero"><div class="names'+(s.it.length>22?' long':'')+'"><h2>'+safe(s.it)+'</h2><span lang="bn">'+safe(s.bn)+'</span></div></header><div class="rowlist">'+content(s)+'</div>'+footer;
  $('hint').querySelector('span').textContent=n===17?'Tocca la scheda per ingrandirla':s.words?'Tocca una parola per leggere gli esempi':'Tocca una riga per la traduzione in bangla';
  $('links').querySelectorAll('button').forEach(el=>{el.setAttribute('aria-current',String(+el.dataset.p===n))});
  closeDrawer();
  book.scrollTo(0,0);
  drawHeader();centerLink();

 }
 function indexBuild(){
  const links=$('links');
  for(const s of sheets){
   const n=s.page,button=document.createElement('button');
   const img=n===17?originals[n]:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(illustration(n,true,'mini'+n));
   button.innerHTML='<span class="no">'+num(n)+'</span><span><b>'+safe(s.it)+'</b><small>'+safe(s.note)+'</small></span><span'+(n===17?' class="dawnThumb"':'')+'><img loading="lazy" alt="" src="'+safe(img)+'"></span>';
   button.dataset.p=n;
   button.onclick=()=>openSheet(n);
   links.append(button);
  }
 }
 function filter(){
  const q=$('query').value.toLowerCase().trim();
  let count=0;
  for(const b of $('links').querySelectorAll('button')){
   const s=sheets[+b.dataset.p-1];
   b.hidden=q!==''&&!(Number(q)===s.page||[s.it,s.bn,s.note,...s.entries.flatMap(e=>[e.it,e.bn,...e.examples.map(x=>x.cue)]),...(s.examples||[]).flatMap(e=>[e.it,e.bn]),...(s.words||[]).flatMap(w=>[w.word,w.meaning])].join(' ').toLowerCase().includes(q));
   if(!b.hidden)count++;
  }
  $('links').querySelector('p')?.remove();
  if(!count)$('links').insertAdjacentHTML('beforeend','<p>Nessuna scheda trovata.</p>');
  $('links').scrollTop=0;
 }
 function closeDrawer(){
  $('drawer').classList.remove('open');$('veil').hidden=true;$('stage').inert=false;
  book.style.overflow='';
 }
 function openDrawer(){
  $('query').value='';filter();
  if(compact.matches){
   $('drawer').classList.add('open');$('veil').hidden=false;$('stage').inert=true;book.style.overflow='hidden';$('drawer-close').focus({preventScroll:true});
  }else $('query').focus();
  centerLink();
 }
 let originalJob;
 async function showOriginal(id){
  const origin=$('original'),img=$('source'),message=$('originMessage');
  originalJob?.abort();
  const request=new AbortController();
  originalJob=request;
  $('sourceBox').classList.remove('zoom');
  $('zoom').hidden=!!id;
  $('zoom').innerHTML=ico('zoom')+'Zoom';
  $('originTitle').textContent=id?figures[id].name:'Originale · Scheda '+num(current);
  img.hidden=true;
  img.alt=id?figures[id].name:sheets[current-1].it;
  message.hidden=false;
  message.firstElementChild.textContent='Caricamento…';
  $('retry').hidden=true;
  if (!origin.open) origin.showModal();
  $('sourceBox').scrollTo(0,0);
  if(dispose){dispose();dispose=null}
  $('hero')?.querySelector('svg')?.pauseAnimations();
  try{
   if(!id&&!originals[current]){
    const result=await fetchSheet(current,request.signal);
    if(signal.aborted||request.signal.aborted||!origin.open)return;
    if(!result?.original)throw Error('missing_original');
    // The current reference and the dawn poster are the only images retained.
    for(const n of Object.keys(originals))if(n!=='17')delete originals[n];
    originals[current]=asWebp(result.original);
   }
   img.src=id?figures[id].src:originals[current];
   await img.decode();
   if(signal.aborted||request.signal.aborted||!origin.open)return;
   message.hidden=true;img.hidden=false;
  }catch{
   if(signal.aborted||request.signal.aborted||!origin.open)return;
   message.firstElementChild.textContent='Pagina non disponibile.';
   $('retry').hidden=false;
   $('retry').onclick=()=>showOriginal(id);
  }
 }
 $('original').addEventListener('close',()=>{
  originalJob?.abort();$('source').removeAttribute('src');
  if(signal.aborted)return;
  if(current===17)drawHeader();
  else if(active)$('hero')?.querySelector('svg')?.unpauseAnimations();
 });
 $('close').onclick=()=>$('original').close();
 $('zoom').onclick=()=>{const z=$('sourceBox').classList.toggle('zoom');$('zoom').innerHTML=ico('zoom')+(z?'Riduci':'Zoom')};
 $('original').onclick=e=>{if(e.target===$('original'))$('original').close()};
 $('counter').onclick=openDrawer;
 $('drawer-close').onclick=closeDrawer;$('veil').onclick=closeDrawer;
 $('originalBtn').onclick=()=>showOriginal();
 $('prev').onclick=()=>openSheet(current-1);
 $('next').onclick=()=>openSheet(current+1);
 $('query').oninput=filter;
 $('paper').onclick=e=>{if(current===17)showOriginal();else if(e.target.dataset.figure){e.preventDefault();showOriginal(e.target.dataset.figure)}};
 $('motion').onclick=()=>{active=!active;if(active)book.scrollTo(0,0);drawHeader()};
 $('replay').onclick=()=>{active=true;book.scrollTo(0,0);drawHeader()};
 let start;
 $('paper').addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null},{passive:true});
 $('paper').addEventListener('touchend',e=>{
  if(!start||e.touches.length||window.visualViewport?.scale>1)return;
  const t=e.changedTouches[0],x=t.clientX-start.clientX,y=t.clientY-start.clientY;start=null;
  if(Math.abs(x)>62&&Math.abs(x)>Math.abs(y)*1.6){if(e.cancelable)e.preventDefault();openSheet(current+(x<0?1:-1))}
 },{passive:false});
 book.addEventListener('keydown',e=>{
  if($('original').open)return;
  if(e.key==='Escape'&&!$('veil').hidden){e.preventDefault();closeDrawer();$('counter').focus();return}
  if(e.target===$('query')||!$('veil').hidden||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='ArrowRight')openSheet(current+1);
  if(e.key==='ArrowLeft')openSheet(current-1);
 });
 document.addEventListener('visibilitychange',()=>{
  let art=$('hero')?.querySelector('svg');if(!art)return;
  if(document.hidden)art.pauseAnimations();else if(active&&!$('original').open)art.unpauseAnimations();
 },{signal});
 function resetMotion(){
  active=motionAllowed();
  if(!$('original').open)drawHeader();
 }
 compact.addEventListener('change',closeDrawer,{signal});
 reduce.addEventListener('change',resetMotion,{signal});
 window.addEventListener('magic-quiz-preferences',resetMotion,{signal});
 $('exit').onclick=close;
 book.addEventListener('cancel',e=>{
  e.preventDefault();
  if(!$('veil').hidden)closeDrawer();else close();
 });
 book.addEventListener('close',close,{signal});
 signal.addEventListener('abort',()=>{
  originalJob?.abort();
  dispose?.();
  if($('original').open)$('original').close();
  if(book.open)book.close();
  host.remove();
 },{once:true});
 document.body.append(host);
 indexBuild();
 book.showModal();
 openSheet(first);
}
