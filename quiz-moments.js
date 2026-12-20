// Optional, silent vignettes for the quiz. All artwork is drawn locally.
// The canvas is transient and never participates in layout or hit testing.
const tau = Math.PI * 2;
const {sin, cos, PI} = Math;
const clamp = t => Math.max(0, Math.min(1, t));
const ease = t => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a,b,t) => a + (b-a)*t;
const durations = {deer: 2350, pasture: 3200, snow: 2750, wind: 2500};

function gradient(c,y0,y1,...colors) {
  const g=c.createLinearGradient(0,y0,0,y1);
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
  return g;
}
function patch(c,color,path) {
  c.fillStyle=color;
  c.fill(new Path2D(path));
}
function line(c,color,width,path) {
  c.strokeStyle=color; c.lineWidth=width;
  c.stroke(new Path2D(path));
}
function oval(c,color,x,y,rx,ry,angle=0) {
  c.beginPath(); c.ellipse(x,y,rx,ry,angle,0,tau);
  c.fillStyle=color; c.fill();
}
function place(c,x,y,scale,angle,draw) {
  c.save(); c.translate(x,y); c.scale(scale,scale); c.rotate(angle); draw(); c.restore();
}
function randomSource() {
  let n=923;
  return ()=>{ n=n*16807%2147483647; return n/2147483647; };
}

function pine(c,x,y,h,snow,rnd) {
  place(c,x,y,h/80,0,()=>{
    c.fillStyle="#36504c"; c.fillRect(-1.6,-71,3.2,72);
    for(let i=0;i<7;i++){
      const r=6+i*1.95, a=-80+i*8.2;
      for(const side of [-1,1]){
        const end=side*r*(.84+rnd()*.32);
        patch(c,side<0?"#234c50":"#397164",
          'M0 '+a+' Q'+end*.38+' '+(a+15)+' '+end+' '+(a+22)+' L'+end*.57+' '+(a+21)+' L'+end*.7+' '+(a+24)+' L0 '+(a+22));
        if(snow) line(c,"#f1fbff",2.4,'M0 '+a+' Q'+end*.32+' '+(a+13)+' '+end+' '+(a+21));
      }
    }
  });
}

// Render static terrain once at the final pixel density. The verge, lane
// markings and roadside posts share a single vanishing point.
function valley(c,w,kind) {
  const rnd=randomSource(), ice=kind==="snow", fall=kind==="deer", sky=ice?"#87b6d3":fall?"#ffd692":"#b3dfec";
  const horizon=153, vanishing=w*.54;
  c.fillStyle=gradient(c,12,horizon,sky, ice?"#e8f4fd":"#fff7dd");
  c.fillRect(0,0,w,horizon+2);
  if(!ice){
    const glow=c.createRadialGradient(w*.69,70,12,w*.69,70,84);
    glow.addColorStop(0,"#fff8d5");glow.addColorStop(1,"#fff9d100");
    oval(c,glow,w*.69,70,84,84);
    oval(c,"#fffef2",w*.69,70,22,22);
  }
  for(let i=0;i<w/30;i++){
    const x=rnd()*w,y=35+rnd()*60;
    oval(c,"#fffefa5c",x,y,20+40*rnd(),1.1+rnd()*2.2,-.032);
  }
  for(let layer=0;layer<3;layer++){
    const shade=(ice?["#93b7d1","#769ab4","#416f87"]:["#99b6bb","#77a49e","#437c70"])[layer];
    let x=-85;
    while(x<w+80){
      const size=60+100*rnd(), peak=x+size*.28;
      const y=55+layer*31+rnd()*32+Math.cos(peak/w*2*PI+PI)*12;
      const edge='M'+(x-size*.5)+' 162 L'+(peak-size*.2)+' '+(y+19)+' L'+(peak-size*.12)+' '+(y+16)+' L'+peak+' '+y;
      patch(c,gradient(c,y,164,shade,ice?"#daeafa":"#e7ebd8"),edge+' L'+(peak+size*.11)+' '+(y+11)+' L'+(x+size)+' 162');
      patch(c,"#334d681c",edge+' L'+(peak-size*.09)+' '+(y+26)+' L'+peak+' '+(y+30)+' L'+(x+2)+' 162');
      if(ice&&layer<2) place(c,peak,y,1,0,()=>patch(c,"#f6fcff","M-17 19 L0 0 L23 23 L7 13 L3 18 L-2 8 L-10 21 L-9 13Z"));
      x+=size*.53;
    }
  }
  c.fillStyle=gradient(c,147,250,...(ice?["#d2dee9","#f6faff"]:fall?["#bdc88a","#c19b58"]:["#d3de93","#6fa866"]));
  c.fillRect(0,horizon,w,110);
  for(let i=0;i<w/2;i++) {
    const x=rnd()*w, d=Math.min(1,Math.abs(x-vanishing)/(w*.47)), h=d*(12+rnd()*41);
    if(h<3)continue;
    const color=(ice?["#87a8ba","#668e9e","#426c80"]:fall?["#e3ae50","#b87034","#6e8866"]:["#88aa66","#5f8c57","#548772"])[i%3];
    if(ice||i%3===0)patch(c,color,'M'+(x-h*.22)+' 155 L'+x+' '+(155-h)+' L'+(x+h*.22)+' 155Z');
    else oval(c,color,x,154-h*.3,h*.37,h*.6);
  }
  for(const side of [-1,1]){
    for(let i=0;i<7;i++){
      const t=(i+1)/7;
      pine(c,vanishing+side*(w*.48*t**.48+10*rnd()),152+19*t,20+93*t*rnd()+i*4,ice,rnd);
    }
  }
  c.fillStyle=gradient(c,144,177,"#ffffff00",ice?"#effaff65":"#ffefbf52","#ffffff00");c.fillRect(0,144,w,33);
  function roadX(y){return vanishing-(y-horizon)*.25;}
  function edge(y,k){return roadX(y)+(y-horizon)*k;}
  function stripe(k,dk,from,to,color){
    patch(c,color,'M'+edge(from,k)+' '+from+' L'+edge(from,k+dk)+' '+from+' L'+edge(to,k+dk)+' '+to+' L'+edge(to,k)+' '+to);
  }
  stripe(-2.66,5.32,horizon,264,gradient(c,153,257,...(ice?["#bdcdd9","#69869b"]:["#a9aca5","#657178","#4b585f"])));
  for(const sign of [-1,1]){
    stripe(2.42*sign,.1*sign,154,264,"#fffdf1df");
    for(const dy of [6,12,24,49,94]) {
      const x=edge(153+dy,sign*2.85);
      place(c,x,153+dy,dy/46,0,()=>{
        c.fillStyle="#fffcf3"; c.fillRect(-3,-34,6,34);
        c.fillStyle="#233843"; c.fillRect(-3,-33,6,11);
        c.fillStyle=sign>0?"#ed4532":"#fff"; c.fillRect(-1.6,-31,3.2,6);
      });
    }
  }
  for(const dy of [2,5,11,22,43,86]) stripe(-.046,.092,horizon+dy,horizon+dy*1.38,"#fffcf1e0");
  for(let i=0;i<w*1.7;i++){
    const x=rnd()*w,y=156+rnd()*104;
    if(Math.abs(x-roadX(y))<2.66*(y-horizon)){
      oval(c,i%2?"#23344915":"#ffffff23",x,y,rnd()*2,.45);
    }else{
      line(c,ice?"#faffff88":i%2?"#fff1c25f":"#2456434a",1,'M'+x+' '+y+'l'+(1+rnd()*4)+' '+(-rnd()*8));
    }
  }
}

// Hoof positions are relative to the hip or shoulder. A planted hoof
// travels backward at the speed of the body while the other pair recovers.
const hind = [[-16,16,-32,23,-62,28],[-9,19,-28,28,-52,39],[5,18,-14,34,-23,41],
  [16,17,1,36,14,47],[18,19,6,37,29,60],[10,18,-7,34,6,60],[1,21,-16,37,-17,64],
  [-8,20,-24,36,-40,63],[-13,17,-32,30,-54,49],[-17,15,-34,24,-62,34]];
const fore = [[14,13,35,19,62,29],[12,16,30,31,45,51],[3,21,17,37,24,65],
  [-6,19,1,36,1,60],[-13,17,-10,36,-22,60],[-16,16,-17,34,-38,49],
  [-12,15,-3,31,-25,38],[-2,15,12,30,-3,39],[6,14,23,22,12,37],[11,12,32,14,43,34]];
function gait(frames,t){
  const u=(t-Math.floor(t))*frames.length, a=Math.floor(u);
  return frames[a].map((x,i)=>mix(x,frames[(a+1)%frames.length][i],u-a));
}
function limb(c,x,phase,rear,near,style,ground) {
  const p=phase-Math.floor(phase), deer=style==="deer", cow=style==="cow";
  let knee,ankle,hoof;
  if(deer){
    const [a,b,d,e,f,g]=gait(rear?hind:fore,p);
    knee=[a,b];ankle=[d,e];hoof=[f,Math.min(g,ground)];
    if(rear?p>=.4&&p<=.7:p>=.2&&p<=.4)hoof[1]=ground;
  }else{
    const airborne=p>.5 ? sin(tau*(p-.5)) : 0;
    const dx=p<.5?22-88*p:-22*cos(tau*(p-.5));
    const dy=ground-(cow?11:17)*airborne;
    knee=[dx*.21+(rear?7:-5),20];
    ankle=[dx*.61+(rear?-6:4)+(rear?-2:10)*airborne,dy*.64];
    hoof=[dx,dy];
  }
  const thick=cow?1.26:1;
  const dark=cow?"#272c34":deer?"#562e22":"#513d2d";
  const color=near?(cow?"#f9eee0":deer?"#ab5529":"#c29965"):dark;
  const joint=(a,b,r,s,tint)=>{
    place(c,a[0],a[1],1,Math.atan2(b[1]-a[1],b[0]-a[0]),()=>{
      const n=Math.hypot(b[1]-a[1],b[0]-a[0]);
      patch(c,tint,'M0 '+(-r)+' L'+n+' '+(-s)+' Q'+(n+2*s)+' 0 '+n+' '+s+' L0 '+r+' Q'+(-2*r)+' 0 0 '+(-r));
    });
  };
  place(c,x,0,1,0,()=>{
    joint([0,-3],knee,(rear?13:9)*thick,(rear?7:5)*thick,color);
    joint(knee,ankle,(rear?7:4.7)*thick,2.7*thick,color);
    joint(ankle,[hoof[0]-1,hoof[1]-3],2.65*thick,1.7*thick,near&&!cow?"#784328":color);
    place(c,hoof[0],hoof[1],thick,0,()=>patch(c,"#35271f","M-3 -5L1 -5L5 -1L4 0H-3Z"));
  });
}

// Pivot the head independently of the stride so the eye stays level.
function eye(c,x,y){
  oval(c,"#381f19",x,y,2.4,1.9,-.15);
  oval(c,"#fffde5",x+.75,y-.65,.77,.77);
}
function stag(c,phase,ground) {
  const pulse=sin(tau*phase);
  limb(c,-32,phase+.1,true,false,"deer",ground);
  limb(c,31,phase+.1,false,false,"deer",ground);
  const coat=gradient(c,-23,18,"#713420","#ba5b27","#d4813a","#f1bd76");
  place(c,-42,-14,1,.28*pulse,()=>{
    patch(c,"#fdf1d0","M3 11Q-14 3 -18 -11Q-5 -10 3 -2Z");
    patch(c,"#663121","M3 7Q-8 -2 -18 -11Q-4 -9 3 -3Z");
  });
  patch(c,coat,"M-48 -4Q-48 -25 -21 -22Q5 -17 29 -21C57 -21 48 10 34 15Q22 21 3 14Q-14 9 -34 15Q-49 14 -48 -4");
  patch(c,"#fff3d4","M-47 -11Q-40 -15 -33 -9L-43 10Q-49 8 -47 -11M-16 12Q8 9 23 14L32 16Q15 19 -16 12Z");
  patch(c,gradient(c,-46,10,"#6a3422","#994523","#b85f2b"),"M10 -19Q29 -21 45 -44L64 -38Q49 -21 44 3L38 8Z");
  patch(c,"#ffe5b6","M61 -37L68 -34L57 -27L55 -20L53 -23L45 -4Q47 -25 61 -37");
  limb(c,-32,phase,true,true,"deer",ground);
  limb(c,31,phase,false,true,"deer",ground);
  oval(c,coat,-31,-2,14.4,17,-.37);
  oval(c,coat,31,-1,11,15,-.4);
  line(c,"#f5ad5e",1.3,"M-43 -13Q-36 -23 -21 -20Q2 -17 12 -19");
  place(c,59,-42+pulse*1.6,1,pulse*.05,()=>{
    for(const side of [1,0]){
      place(c,side*5,0,1,side*.23,()=>{
        line(c,side?"#875132":"#4d3021",3.1,"M3 -6C0 -27 -23 -15 -39 -43M-12 -20Q-21 -29 -20 -38M-2 -13L2 -23");
        line(c,"#573220",1.9,"M-27 -29Q-34 -40 -31 -47M-22 -25L-41 -33M-17 -24L-16 -32M-37 -40L-44 -46");
      });
    }
    patch(c,"#6a301c","M-4 0Q-16 -1 -26 -15Q-9 -16 -4 0");
    patch(c,"#ffcf92","M-5 -2L-21 -13Q-11 -12 -5 -2");
    patch(c,"#93451f","M-13 4Q-5 -15 10 -6L27 5L25 11L16 11L7 9L-2 12Z");
    patch(c,"#da823a","M-5 -3Q7 -9 24 6L17 9L7 5L0 8Z");
    patch(c,"#ffe9bd","M4 5L23 9L25 10Q15 13 4 5");
    oval(c,"#321e19",25,6,3.8,2.8,-.4);
    eye(c,7,0);
  });
}

function livestock(c,phase,ground,goat) {
  const type=goat?"goat":"cow", a=sin(tau*phase);
  const coat=goat?gradient(c,-22,20,"#794522","#cf904f","#f0c288"):gradient(c,-28,28,"#fffff6","#fff9e8","#c8b7a4");
  const ink=goat?"#623a28":"#202932";
  place(c,-46,-15,1,.15*a,()=>{
    if(goat)patch(c,"#734623","M5 11Q-12 5 -11 -15Q-5 -3 8 -5Z");
    else {
      line(c,ink,3.3,"M5 -4C-12 -3 -3 8 -16 28");
      patch(c,ink,"M-16 23Q-23 27 -22 43Q-15 38 -16 23");
    }
  });
  limb(c,-34,phase+.5,true,false,type,ground);
  limb(c,33,phase,false,false,type,ground);
  if(!goat) oval(c,"#de9785",-26,21,15,9);
  patch(c,coat,"M-51 -6Q-51 -28 -33 -26L24 -24C53 -31 60 15 34 21Q-13 34 -43 13Z");
  if(!goat)patch(c,ink,"M-38 -26Q-11 -24 -2 -25C-7 -16 -17 -19 -15 -5Q-16 8 -32 7L-46 -7ZM8 -24L29 -25Q50 -23 44 1Q22 6 24 -7C19 -15 9 -4 8 -24M-2 22C-9 13 -4 4 7 11Q20 11 17 24Z");
  limb(c,-34,phase,true,true,type,ground);
  limb(c,33,phase+.5,false,true,type,ground);
  oval(c,coat,-35,-1,15,19,-.4);
  if(!goat)oval(c,ink,-39,-9,12,16,.22);
  patch(c,coat,"M20 -23L52 -37L67 -22L45 14Q18 19 20 -23Z");
  if(!goat){
    line(c,"#a32920",4,"M34 -28Q37 -9 55 -4");
    patch(c,"#e19527","M46 -5L52 -6L57 6L43 7Z");
    line(c,"#ffd656",2,"M43 7L57 6");
  }
  place(c,57,-29+2*a,1,goat?-.19+a*.07:.12+a*.08,()=>{
    if(goat){
      patch(c,"#47342a","M-5 -4Q-11 -31 -31 -32Q-9 -37 3 -6M3 -6Q-2 -31 -24 -40Q-1 -37 9 -6");
      patch(c,"#653c22","M17 17Q18 27 8 33L9 14");
    }else{
      patch(c,"#956e46","M-5 -9Q-19 -9 -21 -23Q-14 -14 0 -18M6 -14Q17 -17 22 -24Q23 -14 10 -6");
    }
    patch(c,coat,"M-10 5C-21 -15 7 -26 15 -9L26 10Q23 22 9 17Z");
    patch(c,ink,"M-6 -4Q-20 -17 -30 -5Q-21 7 -6 -4M-12 -9Q-7 -20 9 -15Q-1 -8 6 -4L1 4L-9 3Z");
    oval(c,goat?ink:"#eea897",20,13,goat?7:11,goat?4:7,-.27);
    oval(c,"#492a24",25,11,1.7,1.4);
    eye(c,7,-4);
  });
}

function crossing(c,w,t,kind) {
  const deer=kind==="deer";
  const center=deer?mix(-106,w+106,t):mix(-146,w+165,t);
  const draw=(x,s,y,goat)=>{
    const phase=(x-w/2)/s/(deer?230:goat?116:108);
    const {lift,ground}=stride(phase,deer,goat);
    oval(c,"#24343842",x,y+1,(65-lift)*s,5*s);
    oval(c,"#1923272e",x,y,(44-lift)*s,2.5*s);
    place(c,x,y-ground*s,s,0,()=>deer?stag(c,phase,ground):livestock(c,phase,ground,goat));
  };
  if(deer) draw(center,1,211,false);
  else {
    draw(center+45,1.13,196,false);
    draw(center-80,.73,218,true);
  }
}

function stride(phase,deer,goat=false) {
  const lift=deer?11*cos(tau*phase):goat?6*cos(2*tau*phase):1.8*cos(2*tau*phase);
  return {lift,ground:(deer?68:goat?56:53)+lift};
}

function weather(c,w,t,snow) {
  const rnd=randomSource();
  if(snow) {
    for(let i=0;i<w*.72;i++){
      const depth=rnd(), size=.7+depth**3*3.1;
      const x=(rnd()*w+t*95+sin(t*6+i)*16+w)%w;
      const y=(rnd()*268+t*(80+depth*224))%268;
      oval(c,"#f8fdff63",x,y,size*1.6,size*1.6);
      if(i%18===0){
        place(c,x,y,size*1.05,t+i,()=>{
          for(let j=0;j<6;j++){
            line(c,"#fff",.65,"M0 0L0 -3M-.8 -2.6L0 -1.7L.8 -2.6");
            c.rotate(PI/3);
          }
        });
      }else oval(c,"#ffffffed",x,y,size,size);
    }
    return;
  }
  for(let i=0;i<8;i++){
    const x=(t*(w+540)*1.3+i/8*(w+540))%(w+540)-270;
    place(c,x,63+rnd()*116,.6+rnd()*.8,-.095,()=>{
      patch(c,"#ffffffbc","M-141 0Q-68 -6 21 0Q-50 1 -141 0");
      line(c,"#ffffffca",2.4,"M-66 7Q42 8 68 -1C100 -13 63 -39 59 -16C58 -9 63 -8 67 -8");
      line(c,"#ffffffa8",1.3,"M-85 14Q20 16 93 9");
    });
  }
  for(let i=0;i<43;i++){
    const x=(rnd()*(w+80)+t*(w+80)*(1+rnd()*.6))%(w+80)-40;
    const y=76+rnd()*109+sin(i+t*10)*26;
    place(c,x,y,.53+rnd(),sin(i+t*9)*1.7,()=>{
      c.scale(1,.2+.8*Math.abs(cos(i+t*12)));
      patch(c,["#ca5524","#eb9a28","#437942","#afa334"][i%4],"M-9 0Q-3 -9 10 0Q-4 9 -9 0");
      line(c,"#fff8c090",.9,"M-11 0L6 0");
    });
  }
  for(let i=0;i<3;i++){
    const p=(t-.13*i)/.74;
    if(p<0||p>1)continue;
    const x=mix(-64,w+64,p);
    place(c,x,146-63*sin(p*PI)+i*28+14*sin(t*12+i),.86+i*.17,.7*sin(p*tau+i)-.3,()=>{
      const bend=sin(i+p*9)*11;
      const sheet='M-26 -21Q0 '+(-21+bend)+' 26 -21V19Q0 '+(19+bend)+' -26 19Z';
      place(c,1,3,1,0,()=>patch(c,"#15363e30",sheet));
      patch(c,gradient(c,-23,23,"#f3ffff","#ffffff","#c9e6ef"),sheet);
      place(c,-16,bend*.26,1,0,()=>{
        line(c,"#075751",3,"M-4 -5C-3 -12 7 -10 6 -4Q5 -1 1 1V3");
        oval(c,"#075751",1,8,1.8,1.8);
        line(c,"#68938d",2,"M13 -7H34M13 -1H29");
        line(c,"#1b9566",4,"M14 7H20");
        line(c,"#e17051",4,"M27 7H33");
      });
    });
  }
}

function area(){
  const rect=selector=>document.querySelector(selector)?.getBoundingClientRect();
  const reading=rect(".quiz-reading-space"), content=rect(".quiz-question-content"), controls=rect(".controls");
  if (!reading?.width || !content?.height || !controls || rect("#quiz-help-workspace")?.height) return null;
  const theory=rect("#quiz-theory-slot");
  const y=reading.top;
  const clear=Math.max(content.bottom,rect("#quiz-help-tools")?.bottom || 0,y)-y;
  const bottom=Math.min(controls.top,reading.bottom,theory?.height?theory.top:Infinity,innerHeight);
  if(bottom-y-clear<106) return null;
  return {y,width:document.documentElement.clientWidth,h:bottom-y,clear};
}

// The sky extends up behind the sentence. Keep the terrain in proportion
// across portrait and landscape screens, with the brightest wash under text.
function scenery(c,width,h,clear,kind,scale) {
  const offset=h-260*scale;
  c.fillStyle=kind==="deer"?"#ffd692":kind==="snow"?"#87b6d3":"#b3dfec";
  c.fillRect(0,0,width,offset+1);
  place(c,0,offset,scale,0,()=>valley(c,width/scale,kind));
  const wash=c.createLinearGradient(0,0,0,h);
  const light=(y,opacity)=>wash.addColorStop(clamp(y/h),"rgba(0,0,0,"+opacity+")");
  light(0,0);
  light(clear*.65,.12);
  light(clear,.23);
  light(mix(clear,h,.31),.56);
  light(mix(clear,h,.59),.74);
  light(mix(clear,h,.77),.5);
  light(mix(clear,h,.91),.14);
  light(h,0);
  c.globalCompositeOperation="destination-in";
  c.fillStyle=wash;
  c.fillRect(0,0,width,h);
}

export function playScene(kind,signal,cancel) {
  const box=area();
  const surface=document.querySelector(".quiz-container");
  if(!surface || !box || signal.aborted || document.hidden || !durations[kind]) return false;
  const {y,width,h,clear}=box;
  const density=Math.min(devicePixelRatio || 1,2,Math.sqrt(1500000/(width*h)));
  const scale=Math.min(h,width*1.04)/260;
  const ground=Math.max(h-49*scale,mix(clear,h,.73));
  const size=Math.min(1.62,width/365,(ground-clear)/(kind==="deer"?188:127));
  const canvas=document.createElement("canvas");
  const terrain=document.createElement("canvas");
  canvas.className="quiz-moment";
  canvas.setAttribute("aria-hidden","true");
  Object.assign(canvas.style, {
    position:"fixed",pointerEvents:"none",left:"0",top:y+"px",
    width:width+"px",height:h+"px",opacity:"0",zIndex:"-1",
    maskImage:"linear-gradient(90deg, transparent, #000a 7%, black 19%, black 81%, #000a 93%, transparent)"
  });
  const c=canvas.getContext("2d"), back=terrain.getContext("2d");
  if(!c||!back) return false;
  for(const ctx of [c,back]){
    ctx.canvas.width=Math.round(width*density);
    ctx.canvas.height=Math.round(h*density);
    ctx.setTransform(canvas.width/width,0,0,canvas.height/h,0,0);
    ctx.lineJoin=ctx.lineCap="round";
  }
  scenery(back,width,h,clear,kind,scale);
  let frame,start;
  const isolation=surface.style.isolation;
  signal.addEventListener("abort",()=>{
    cancelAnimationFrame(frame);
    canvas.remove();
    surface.style.isolation=isolation;
  },{once:true});
  if(typeof ResizeObserver==="function"){
    const watcher=new ResizeObserver(()=>{
      const now=area();
      if(!now || Math.abs(now.y-y)>1 || now.h<h-1 || now.clear>clear+1) cancel();
    });
    signal.addEventListener("abort",()=>watcher.disconnect(),{once:true});
    document.querySelectorAll(".quiz-reading-space,.quiz-question-content,#quiz-help-tools,#quiz-theory-slot,#quiz-help-workspace,.controls").forEach(el=>watcher.observe(el));
  }
  document.querySelector(".quiz-reading-space").addEventListener("scroll",cancel,{passive:true,signal});
  surface.style.isolation="isolate";
  surface.append(canvas);
  function paintMoment(now){
    if(signal.aborted)return;
    try{
      start ??= now;
      const t=(now-start)/durations[kind];
      if(t>=1 || document.hidden) return cancel();
      c.clearRect(0,0,width,h);
      c.drawImage(terrain,0,0,width,h);
      c.save();
      if(kind==="deer"||kind==="pasture"){
        c.globalAlpha=.91;
        place(c,0,ground-211*size,size,0,()=>crossing(c,width/size,t,kind));
      }else{
        const weatherScale=Math.min(scale,(h-clear)/230);
        c.globalAlpha=.82;
        place(c,0,h-260*weatherScale,weatherScale,0,()=>weather(c,width/weatherScale,t,kind==="snow"));
      }
      c.restore();
      canvas.style.opacity=String(ease(t/.18)*ease((1-t)/.21));
      frame=requestAnimationFrame(paintMoment);
    }catch{cancel();}
  }
  frame=requestAnimationFrame(paintMoment);
  return true;
}

// In the study list only the animal crosses the top edge of the open row.
// Keep the bitmap the size of the animal, independent of the width of the list.
export function playRowAnimal(kind,card,dock,signal,cancel) {
  const box=card.getBoundingClientRect();
  const space=box.top-dock.getBoundingClientRect().bottom;
  if(signal.aborted || document.hidden || !card.isConnected || box.width<200 ||
     space<56 || box.top>innerHeight-32) return false;
  const deer=kind==="deer";
  const height=Math.min(space-5, Math.min(93,56+box.width*.043));
  const size=height/(deer?186:143);
  const width=Math.ceil(size*210);
  const canvas=document.createElement("canvas");
  const c=canvas.getContext("2d");
  if(!c) return false;
  const dpr=Math.min(3,devicePixelRatio||1);
  canvas.width=Math.ceil(width*dpr);
  canvas.height=Math.ceil((height+6)*dpr);
  canvas.className="study-row-animal";
  canvas.setAttribute("aria-hidden","true");
  Object.assign(canvas.style,{
    position:"fixed",pointerEvents:"none",zIndex:"3",opacity:"0",
    width:width+"px",height:(height+6)+"px",top:(box.top-height)+"px",left:"0"
  });
  const travel=box.width-16, duration=(deer?1180:1710)+travel*(deer?1.42:1.75);
  const startX=box.left+8-width/2;
  c.setTransform(dpr,0,0,dpr,width*dpr/2,height*dpr);
  c.lineCap=c.lineJoin="round";
  let frame,start;
  signal.addEventListener("abort",()=>{
    cancelAnimationFrame(frame);
    canvas.remove();
  },{once:true});
  document.body.append(canvas);
  function paintCrossing(now){
    if(signal.aborted) return;
    try {
      start ??= now;
      const t=(now-start)/duration;
      if(t>=1 || document.hidden || !card.isConnected ||
         Math.abs(card.getBoundingClientRect().top-box.top)>1) return cancel();
      const distance=travel*t;
      const phase=(distance-travel*.5)/size/(deer?230:122);
      const {ground}=stride(phase,deer);
      c.clearRect(-width/2,-height,width,height+6);
      place(c,0,-ground*size,size,0,()=>{
        if(deer) stag(c,phase,ground);
        else livestock(c,phase,ground,false);
      });
      canvas.style.transform="translate3d("+(startX+distance)+"px,0,0)";
      canvas.style.opacity=String(ease(t/.11)*ease((1-t)/.11));
      frame=requestAnimationFrame(paintCrossing);
    } catch { cancel(); }
  }
  frame=requestAnimationFrame(paintCrossing);
  return true;
}
