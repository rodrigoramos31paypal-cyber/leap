// Referências do treino guiado, utilizadas na ausência de uma execução associada.
(()=>{'use strict';
const key=s=>s.trim().toLowerCase().replace(/[-‑– ]+/g,' ');
const library=new Map();
function register(names,draw){
 for(const name of names)library.set(key(name),{name,draw});
}
const original=['Incline push-up','Backpack row','Bottle press','Plank'];
register([...original,'Backpack row com maior carga'],null);
const aliases={
 'Flexão inclinada':'Incline push-up','Remada com mochila':'Backpack row','Prancha':'Plank',
 'Press com garrafas':'Bottle press','Bottle Shoulder Press':'Bottle press',
 'Chair Sit-to-Stand':'Sit-to-stand','Supported Single-Arm Backpack Row':'Supported backpack row',
 'Floor Glute Bridge':'Glute bridge','Incline Bench Press':'Incline dumbbell press',
 'Seated Row':'Seated cable row','Cable Triceps Pushdown':'Triceps pushdown','Cable Glute Kickback':'Cable kickback'
};
const synonyms=new Map(Object.entries(aliases).map(([k,v])=>[key(k),key(v)]));
function lookup(name){
 const k=key(name);
 return library.get(synonyms.get(k)||k);
}
const codecs={mp4:['avc1.42E01E','avc1.640028'],webm:['vp8','vp9']};
function mount(root,name){
 const item=lookup(name);
 if(!item)return null;
 const art=illustration(root,item);
 if(item.name!==original[0]||!art)return art;
 const formats=Object.keys(codecs);

 // Só trocar a ilustração quando se conseguir descodificar o primeiro fotograma.
 const canvas=root.firstElementChild,media=root.parentElement;
 let video,playing=false,disposed=false;
 function describe(){
  if(disposed)return;
  const clip=root.firstElementChild===video;
  const label=media.querySelector('.gw-example');
  const control=media.querySelector('#guidedMotion');
  if(!label||!control)return;
  label.textContent=clip?'Vídeo de teste · IA':'Ilustração de teste';
  // Manter a zona dos pés livre durante toda a repetição.
  label.classList.toggle('gw-ai',clip);
  control.setAttribute('aria-label',(playing?'Pausar ':'Reproduzir ')+(clip?'vídeo':'ilustração'));
 }
 function release(){
  if(!video)return;
  video.onerror=video.onloadeddata=null;
  video.pause();
  video.removeAttribute('src');
  video.load();
  video=null;
 }
 function playClip(clip){
  clip.play().catch(error=>{
   if(clip!==video||!playing||error.name==='AbortError')return;
   if(error.name==='NotAllowedError')media.querySelector('#guidedMotion')?.click();
   else fallback();
  });
 }
 function fallback(){
  release();
  root.replaceChildren(canvas);
  if(playing)art.play();
  describe();
  load();
 }
 function load(){
  const format=formats.shift();
  if(!format)return;
  const clip=document.createElement('video');
  if(!codecs[format].some(codec=>clip.canPlayType('video/'+format+'; codecs="'+codec+'"')))return load();
  video=clip;
  clip.muted=clip.defaultMuted=clip.loop=clip.playsInline=true;
  clip.preload='auto';
  clip.style.cssText=canvas.style.cssText;
  clip.onerror=()=>{if(clip===video)fallback()};
  clip.onloadeddata=()=>{
   if(clip!==video)return;
   art.pause();
   root.replaceChildren(clip);
   describe();
   if(playing)playClip(clip);
  };
  clip.src='/assets/treino/videos/flexao-inclinada.'+format;
 }
 load();
 // O botão do treino é atualizado pelo próprio treino logo após play/pause.
 // Sincronizar o texto acessível depois, incluindo quando o descanso termina.
 return {
  play(){
   playing=true;
   if(video&&video.parentNode===root)playClip(video);else art.play();
   queueMicrotask(describe);
  },
  pause(){
   playing=false;
   art.pause();
   video?.pause();
   queueMicrotask(describe);
  },
  destroy(){disposed=true;release();art.destroy();root.replaceChildren()}
 };
}
function illustration(root,item){
 const type=item.name==='Backpack row com maior carga'?1:original.indexOf(item.name);
 const canvas=document.createElement('canvas');
 canvas.width=900;canvas.height=600;
 canvas.style.cssText='display:block;width:100%;height:100%;object-fit:contain;pointer-events:none';
 root.append(canvas);
 const c=canvas.getContext('2d');
 if(!c){canvas.remove();return null}
 c.scale(2.5,2.5);
 const offset=([x,y],dx,dy)=>[x+dx,y+dy];
 function line(a,b,color,w){
  c.beginPath();c.strokeStyle=color;c.lineWidth=w;c.lineCap='round';c.moveTo(...a);c.lineTo(...b);c.stroke();
 }
 function ellipse(p,w,h,color,angle=0){
  c.fillStyle=color;c.beginPath();c.ellipse(...p,w,h,angle,0,Math.PI*2);c.fill();
 }
 function box(x,y,w,h,r,color){
  c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
 }
 // Construção do cotovelo a partir do comprimento dos dois segmentos do braço.
 function joint(a,b,l1,l2,side){
  const [dx,dy]=[b[0]-a[0],b[1]-a[1]],d=Math.hypot(dx,dy);
  if(d<.001)return offset(a,0,l1);
  const mid=(l1*l1-l2*l2+d*d)/(2*d),h=side*Math.sqrt(Math.max(0,l1*l1-mid*mid));
  return offset(a,(dx*mid-dy*h)/d,(dy*mid+dx*h)/d);
 }
 const mint='#bcf89c',skin='#eab68c',heel='#dbebe2',shorts='#507765',sock='#e4f1ea';
 function segment(a,b,w1,w2,color){
  const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
  const dx=Math.cos(angle+Math.PI/2),dy=Math.sin(angle+Math.PI/2);
  c.fillStyle=color;c.beginPath();
  c.moveTo(...offset(a,w1*dx,w1*dy));c.lineTo(...offset(b,w2*dx,w2*dy));
  c.lineTo(...offset(b,-w2*dx,-w2*dy));c.lineTo(...offset(a,-w1*dx,-w1*dy));c.closePath();c.fill();
  ellipse(a,w1,w1,color);ellipse(b,w2,w2,color);
 }
 function leg(hip,knee,ankle,tip,rear=false){
  const thigh=offset(knee,(hip[0]-knee[0])*.41,(hip[1]-knee[1])*.41);
  segment(thigh,knee,8,6,rear?'#b8896e':skin);
  segment(hip,thigh,12,10,rear?'#395d50':shorts);
  line(offset(hip,-1,-5),offset(thigh,0,-5),rear?'#567669':'#719987',2);
  segment(knee,ankle,6,4,rear?'#b8896e':skin);
  const calf=offset(knee,(ankle[0]-knee[0])*.38,(ankle[1]-knee[1])*.38);
  segment(knee,calf,5.8,7.3,rear?'#b8896e':skin);
  segment(calf,ankle,7.3,4,rear?'#b8896e':skin);
  line(offset(ankle,(knee[0]-ankle[0])*.23,(knee[1]-ankle[1])*.23),ankle,rear?'#759180':sock,11);
  line(ankle,tip,rear?'#688477':heel,12);
  line(offset(ankle,0,5),offset(tip,0,5),rear?'#628476':mint,3);
  if(!rear)for(const t of [.4,.56]){const v=offset(ankle,(tip[0]-ankle[0])*t,(tip[1]-ankle[1])*t);line(offset(v,-1,-3),offset(v,1,1),'#79a38e',1.8)}
 }
 function torso(h,s,rear=false){
  const ang=Math.atan2(s[1]-h[1],s[0]-h[0]);
  const len=Math.hypot(h[0]-s[0],h[1]-s[1]);
  c.save();c.translate(...h);c.rotate(ang);
  ellipse([0,0],16,15,shorts);
  box(-2,-14,len+7,28,8,'#75ae84');
  c.beginPath();c.moveTo(6,-14);c.bezierCurveTo(22,-12,len-18,-20,len,-19);
  c.quadraticCurveTo(len+14,0,len,18);c.bezierCurveTo(len-17,23,22,10,6,14);c.fillStyle=mint;c.fill();
  line([10,-9],[len-12,-12],'#8ed387',2);
  line([13,-6],[27,-7],'#9fe191',1.4);
  line([len-2,0],[len+14,2],'#cd906a',11);
  if(!rear){
   const x=len+24;
   ellipse([x,4],14,11,skin);
   ellipse([x-5,8],8,6,skin);
   ellipse([x+1,14],2.4,2.4,skin);
   ellipse([x+1,-2],14.5,8.5,'#352c28');
   ellipse([x+10,1],6.2,8.9,'#352c28');
   ellipse([x+8,6],5,5,'#352c28');
   ellipse([x-3,3],4,3.8,'#d79874');
   ellipse([x+5,10.5],1.2,1.1,'#362f29');
   line([x-5,12],[x-3,12.5],'#aa6951',1.1);
  }
  c.restore();
 }
 function arm(s,e,h,rear=false){
  const shade=rear?'#a87960':skin;
  segment(s,e,7.5,5.6,shade);segment(e,h,5.6,3.6,shade);ellipse(h,5.5,5,shade);
  line(s,offset(s,(e[0]-s[0])*.36,(e[1]-s[1])*.36),rear?'#79aa81':'#97d18c',17);
 }
 function head([x,y],size=1){
  c.save();c.translate(x,y);c.scale(size,size);c.translate(-180,-58);
   ellipse([180,58],11,13,skin);
   ellipse([180,49],12,6.6,'#352c28');
   ellipse([173,53],4,6,'#352c28');
   for(const side of [-1,1])ellipse([180+side*4,59],1.2,1.2,'#352c28');
   line([178,65],[182,65],'#b87760',1.2);
  c.restore();
 }
 function dumbbell([x,y],angle=0){
  c.save();c.translate(x,y);c.rotate(angle);
  line([-13,0],[13,0],'#bdd3cb',4);
  for(const sign of [-1,1]){
   box(11*sign-4,-9,8,18,2,'#60837b');
   box(11*sign-3,-8,6,3,1,'#a4c4b8');
   line([15*sign,-5],[15*sign,5],'#405f59',3);
  }
  c.restore();
 }
 function bottle(at,angle=0){
  const [x,y]=[0,0];c.save();c.translate(...at);c.rotate(angle);
    box(x-6,y-12,12,25,4,'#78c8bb');box(x-3,y-16,6,5,2,mint);
    box(x-4,y-9,1.5,16,.6,'#ccf4e3');
  c.restore();
 }
 function backpack(at,size=1){
  const [x,y]=[0,0];c.save();c.translate(...at);c.scale(size,size);
   line([x-9,y+13],[x,y],'#88a89d',4);line([x+9,y+13],[x,y],'#88a89d',4);
   box(x-17,y+9,34,39,9,'#446a60');box(x-12,y+25,24,17,5,'#719989');
   line([x-8,y+28],[x+8,y+28],mint,2);
  c.restore();
 }
 const drawing={c,offset,line,ellipse,box,joint,segment,leg,torso,arm,mint,skin,heel,shorts,sock,head,dumbbell,bottle,backpack};
 function paint(t){
  const p=.5-.5*Math.cos(t*2*Math.PI/3.6);
  c.clearRect(0,0,360,240);
  const g=c.createRadialGradient(180,110,5,180,120,165);
  g.addColorStop(0,'#28443a');g.addColorStop(.76,'#152a22');g.addColorStop(1,'#12221d');
  c.save();
  c.translate(0,13);c.scale(1,.89);
  c.fillStyle=g;c.fillRect(0,-16,360,271);
  c.restore();
  for(let col=0;col<19;col++)for(let row=1;row<11;row++)ellipse([col*20,row*20],.65,.65,'#c9eac914');
  line([32,199],[328,199],'#587766',1);
  ellipse([180,196],125,6,'#081c15a0');
  if(item.draw){
   c.save();item.draw(drawing,item.name,p,t);c.restore();
  }else if(type===0||type===3){
   const push=type===0,angle=push?-.68+.23*p:-.14+.01*p,ankle=[65,178];
   const pt=d=>offset(ankle,d*Math.cos(angle),d*Math.sin(angle));
   const h=pt(105),k=pt(52),s=pt(172);
   const elbow=push?joint(s,[230,134],36,36,1):[235,193];
   if(push){
    box(211,139,92,11,4,'#86a99c');
    for(const x of [219,285])box(x,149,10,50,3,'#567869');
   }
   const hand=push?[230,134]:[271,193];
   const far=offset(hand,11,0),farShoulder=offset(s,6,0);
   arm(farShoulder,push?joint(farShoulder,far,36,36,1):offset(elbow,9,0),far,true);
   line(far,offset(far,11,2),'#a87960',7);
   leg(h,k,ankle,[79,193]);torso(h,s);
   arm(s,elbow,hand);line(hand,offset(hand,11,2),skin,7);
  }else if(type===1){
   const h=[143,107],s=[204,75],k=[174,143],ankle=[152,187],hand=[207-19*p,142-35*p];
   leg(offset(h,8,0),offset(k,13,0),offset(ankle,17,0),[191,190],true);
   leg(h,k,ankle,[174,190]);torso(h,s);
   backpack(hand,item.name===original[1]?1:1.12);
   arm(s,joint(s,hand,35,34,1),hand);
  }else{
   const h=[180,123],s=[180,79];
   for(const sign of [-1,1])leg(offset(h,sign*7,0),[180+sign*13,155],[180+sign*17,187],[180+sign*30,190]);
   torso(h,s,true);
   head([180,58]);
   for(const sign of [-1,1]){
    const shoulder=[180+sign*17,79],hand=[180+sign*(42-18*p),66-41*p];
    const [x,y]=hand;
    arm(shoulder,joint(shoulder,hand,28,28,sign),hand);
    bottle(hand);
    line([x+sign*5,y+2],[x-sign*2,y+2],skin,7);
   }
  }
 }
 let elapsed=0,previous=0,request=null;
 function frame(now){
  if(previous)elapsed+=(now-previous)/1000;
  previous=now;paint(elapsed);request=requestAnimationFrame(frame);
 }
 const pause=()=>{cancelAnimationFrame(request);previous=0;request=null};
 paint(.18);
 return {pause,play(){if(request===null)request=requestAnimationFrame(frame)},destroy(){pause();canvas.remove()}};
}
window.FocoWorkoutMotion={mount,register,has:name=>Boolean(lookup(name))};
})();

;
// Treino de tronco. As posições dos apoios, polias e eixos dos membros são fixas.
(()=>{
'use strict';
const register=(names,draw)=>window.FocoWorkoutMotion.register(names,draw);
const sides=[-1,1], pad='#618b7c', metal='#7d9d93', frame='#48695e', rubber='#25473d', wire='#c4d9d1';
const polar=([x,y],length,angle)=>[x+length*Math.cos(angle),y+length*Math.sin(angle)];
function seat({line,box},x,y,width){
 for(const foot of [x+10,x+width-10]){
  line([foot,y+6],[foot,195],frame,7);
  box(foot-8,193,16,6,2,metal);
 }
 box(x,y,width,10,4,pad);box(x+2,y,width-4,2,1,'#93b7a9');
}
function tower({box,line,ellipse,mint},x,top,p){
 box(x-17,top,34,197-top,4,rubber);
 for(const a of [-12,12]){
  box(x+a-2,top+3,4,191-top,2,metal);
  line([x+a/2,top+4],[x+a/2,190],frame,1.5);
 }
 const lift=21*p;
 line([x,top+3],[x,143-lift],wire,1.5);
 for(let i=0;i<8;i++){
  const y=143+i*6-(i<3?lift:0);
  box(x-10,y,20,5,1,i<3?'#82a59a':'#57766d');
  ellipse([x,y+2.5],1.3,1.3,i===2?mint:rubber);
 }
 box(x-21,192,42,7,3,metal);
}
function pulley({ellipse},point){
 ellipse(point,7,7,metal);ellipse(point,5,5,rubber);ellipse(point,2,2,'#b1cbc2');
}
function front({leg,torso,head},y=59,x=180,hips=113){
 const h=[x,hips],s=[x,y];
 for(const a of sides)leg([x+a*7,hips],[x+a*13,(hips+187)/2],[x+a*18,187],[x+a*32,192]);
 torso(h,s,true);head([x,y-22]);
}
function stance({leg,torso},hip,shoulder,spread=18){
 const [x,y]=hip;
 leg([x+5,y],[x+spread*.65,150],[x+spread,187],[x+spread+15,192],true);
 leg(hip,[x-spread*.45,150],[x-spread,187],[x-spread+16,192]);
 torso(hip,shoulder);
}

// Presses deitados. O antebraço fica vertical e o cotovelo abre no plano do banco.
register(['Dumbbell bench press','Incline dumbbell press','Dumbbell floor press','Dumbbell pullover'],(d,name,p)=>{
 const {leg,torso,arm,line,box,dumbbell,offset}=d;
 const high=name==='Incline dumbbell press',pull=name==='Dumbbell pullover',floor=pull||name==='Dumbbell floor press';
 const h=[191,floor?179:129],s=high?[134,96]:[124,h[1]];
 if(floor){
  box(64,195,225,4,2,pad);
 }else if(high){
  seat(d,178,145,41);
  line([108,103],[133,194],frame,8);line([132,194],[182,148],frame,6);
  box(119,193,27,6,2,metal);
  line([87,90],[175,141],pad,12);line([89,85],[176,135],'#93b7a9',2);
 }else seat(d,76,145,140);
 leg(offset(h,8,-2),floor?[234,136]:[249,126],floor?[261,185]:[253,185],[274,191],true);
 leg(h,floor?[222,140]:[235,131],floor?[243,188]:[230,188],floor?[261,192]:[248,192]);
 function press(a){
  const shoulder=offset(s,a*5,a*2);
  const angle=(floor?0:-.18)+(floor?1.52:1.70)*p;
  const x=s[0]+a*(17+Math.cos(angle))+(high?22:17)*(1-p);
  const elbow=[x,shoulder[1]-31*Math.sin(angle)];
  const hand=[x,elbow[1]-30];
  arm(shoulder,elbow,hand,a<0);
  dumbbell(hand,.08*a);
 }
 if(!pull)press(-1);
 torso(h,s);
 if(pull){
  // Um só halter, num arco sobre a cabeça e com os cotovelos ligeiramente fletidos.
  const a=-Math.PI/2-1.15*p;
  const elbow=polar(s,34,a+.15),hand=polar(elbow,33,a-.15);
  arm(offset(s,-4,-1),offset(elbow,-4,-2),offset(hand,-3,0),true);
  arm(s,elbow,hand);
  dumbbell(hand,a+Math.PI);
 }else press(1);
});

// Vista superior. O banco, as pernas e as omoplatas mantêm-se no mesmo sítio.
register(['Dumbbell fly'],(d,name,p)=>{
 const {line,box,arm,leg,torso,head,dumbbell}=d;
 for(const y of [41,139])line([139,y],[221,y],metal,7);
 box(153,21,54,137,8,frame);box(157,24,46,129,6,pad);
 torso([180,131],[180,73],true);head([180,50]);
 for(const a of sides){
  leg([180+a*8,131],[180+a*31,161],[180+a*42,178],[180+a*53,191]);
  const s=[180+a*17,73],angle=1.53*p;
  const e=[s[0]+a*30*Math.cos(angle),s[1]+13-7*p];
  const hand=[e[0]+a*29*Math.cos(angle+.24),e[1]-2-6*p];
  arm(s,e,hand);dumbbell(hand,Math.PI/2-.16*a);
 }
});

register(['Shoulder press','Shoulder press com mochila','Lateral raise','Bottle lateral raise'],(d,name,p)=>{
 const {arm,backpack,dumbbell,bottle,joint}=d;
 const pack=name.endsWith('mochila'),raise=name.endsWith('raise');
 const sy=raise?59:80;
 front(d,sy,180,raise?113:124);
 const bagY=70-59*p;
 for(const a of sides){
  const s=[180+a*17,sy];
  if(raise){
   const angle=.18+1.39*p;
   const e=[s[0]+a*32*Math.sin(angle),sy+32*Math.cos(angle)];
   const hand=[e[0]+a*30*Math.sin(angle-.13),e[1]+30*Math.cos(angle-.13)];
   arm(s,e,hand);
   if(name.startsWith('Bottle'))bottle(hand,a*(angle-Math.PI/2));
   else dumbbell(hand,a*(Math.PI/2-angle));
  }else if(pack){
   const hand=[180+a*12,bagY+18];
   const e=[180+a*(17+22*Math.cos(1.43*p)),sy+20-45*p];
   arm(s,e,hand);
  }else{
   const hand=[180+a*(43-21*p),67-43*p];
   arm(s,joint(s,hand,29,29,a),hand);dumbbell(hand);
  }
 }
 if(pack)backpack([180,bagY],.65);
});

register(['Biceps curl','Bottle curl'],(d,name,p)=>{
 const {arm,bottle,dumbbell}=d;
 const s=[161,56];
 function curl(rear){
  const x=s[0]+(rear?11:0),e=[x+3,89];
  const hand=polar(e,32,1.42-2.55*p);
  arm([x,56],e,hand,rear);
  if(name==='Bottle curl')bottle(hand,-.32+1.28*p);
  else dumbbell(hand,-.14+.32*p);
 }
 curl(true);stance(d,[161,111],s,11);curl(false);
});

register(['Seated cable row'],(d,name,p)=>{
 const {arm,leg,torso,joint,offset,line}=d;
 const h=[116,141],s=[119-5*p,85],hand=[183-46*p,102+14*p],anchor=[259,116];
 tower(d,277,73,p);
 line([277,116],anchor,metal,7);line(anchor,offset(hand,7,-2),wire,2);pulley(d,anchor);
 line([207,195],[238,151],metal,7);line([214,194],[272,194],frame,7);
 seat(d,86,156,76);
 leg(offset(h,7,-2),[175,130],[217,175],[229,159],true);
 leg(h,[168,133],[208,182],[221,166]);
 const other=offset(hand,6,-6);
 arm(s,joint(s,other,36,35,1),other,true);
 torso(h,s);
 line(other,offset(hand,9,-2),metal,4);line(hand,offset(hand,9,-2),metal,4);
 arm(s,joint(s,hand,35,34,1),hand);
});

register(['Lat pulldown'],(d,name,p)=>{
 const {arm,leg,torso,head,joint,line,box}=d;
 const y=34+61*p;
 tower(d,275,14,p);
 line([275,21],[180,21],metal,9);line([180,21],[180,y-4],wire,2);
 pulley(d,[180,21]);pulley(d,[275,21]);
 seat(d,144,157,72);
 for(const a of sides)leg([180+8*a,141],[180+29*a,145],[180+33*a,187],[180+48*a,192]);
 torso([180,141],[180,92],true);head([180,70]);
 line([180,135],[180,157],metal,6);
 for(const a of sides){
  const s=[180+17*a,92],hand=[180+45*a,y+3];
  box(180+(a<0?-37:4),129,33,12,5,frame);
  arm(s,joint(s,hand,35,33,a),hand);
 }
 line([147,y],[213,y],metal,5);
 for(const a of sides)line([180+33*a,y],[180+56*a,y+6],'#b2ccc2',5);
});

register(['Face pull','Triceps pushdown'],(d,name,p)=>{
 const {arm,offset,line,ellipse}=d;
 const face=name==='Face pull',anchor=face?[252,36]:[200,21];
 const s=face?[121,58]:[153,59],h=face?[135,112]:[141,112];
 const e=face?[154-56*p,58-6*p]:[154,91];
 const hand=face?[186-57*p,46-10*p]:polar(e,32,-.49+1.81*p);
 const attachment=offset(hand,face?23:6,face?-3:-6);
 tower(d,face?270:245,15,p);
 line([face?270:245,21],anchor,metal,7);line(anchor,attachment,wire,2);pulley(d,anchor);
 const far=offset(hand,face?6:8,face?-8:-4);
 for(const grip of [far,hand]){
  line(attachment,grip,frame,4);ellipse(grip,6,6,rubber);
 }
 ellipse(attachment,4,4,metal);
 arm(offset(s,6,-2),offset(e,8,-4),far,true);
 stance(d,h,s,face?24:12);
 arm(s,e,hand);
});

register(['Cable fly'],(d,name,p)=>{
 const {arm,line}=d;
 front(d);
 for(const a of sides){
  const x=180+a*118,anchor=[x-a*18,45];
  tower(d,x,24,p);line([x,45],anchor,metal,7);pulley(d,anchor);
  // As pegas aproximam-se à frente do peito sem cruzar os pulsos.
  const s=[180+a*17,59],e=[180+a*(47-22*p),65+9*p];
  const hand=[180+a*(74-66*p),72+8*p],ring=[hand[0]+a*11,hand[1]-4];
  line(anchor,ring,wire,2);
  line(ring,[hand[0],hand[1]-5],metal,3);line(ring,[hand[0],hand[1]+5],metal,3);
  arm(s,e,hand);
 }
});

// Remada com apoio. O braço de apoio e os dois pés ficam imóveis.
register(['Single-arm dumbbell row','Single-arm row','Single-arm row com maior carga','Supported backpack row','Dumbbell or Resistance Band Row'],(d,name,p)=>{
 const {leg,torso,arm,joint,line,offset,backpack,bottle,dumbbell}=d;
 const supported=name==='Supported backpack row',band=name==='Dumbbell or Resistance Band Row';
 const h=[132,103],s=supported?[183,67]:[191,78];
 const hand=offset(s,3-32*p,67-36*p);
 const feet=[[105,187],[164,187]];
 leg(offset(h,6,0),[165,145],feet[1],[180,192],true);
 leg(h,[121,145],feet[0],[123,192]);
 if(band){
  const far=offset(hand,12,-6);
  line([114,195],far,'#e1ba76',2.5);line([170,195],hand,'#e1ba76',2.5);
  arm(offset(s,8,0),joint(offset(s,8,0),far,35,34,1),far,true);
 }else{
  const grip=supported?[222,117]:[226,132];
  seat(d,grip[0]-15,grip[1]+5,78);
  arm(s,joint(s,grip,34,33,-1),grip,true);
  line(grip,offset(grip,10,1),'#a87960',7);
 }
 torso(h,s);
 if(supported||name.endsWith('maior carga'))backpack(hand,supported ? .84 : 1);
 arm(s,joint(s,hand,35,34,1),hand);
 if(name==='Single-arm dumbbell row')dumbbell(hand,-.1);
 if(name==='Single-arm row')bottle(hand);
});

register(['Dumbbell reverse fly'],(d,name,p)=>{
 const {leg,arm,torso,dumbbell,ellipse,line}=d;
 // Perspetiva frontal elevada. A cabeça acompanha a inclinação do tronco.
 for(const a of sides)leg([180+9*a,92],[180+29*a,145],[180+26*a,187],[180+41*a,192]);
 torso([180,92],[180,109],true);
 ellipse([180,122],13,12,d.skin);ellipse([180,118],14,13,'#352c28');
 line([176,111],[184,113],'#53443b',2);
 for(const a of sides){
  const angle=-.055+1.6*p,s=[180+a*18,109];
  const e=[s[0]+a*30*Math.sin(angle),s[1]+30*Math.cos(angle)];
  const hand=[e[0]+a*29*Math.sin(angle-.08),e[1]+29*Math.cos(angle-.08)];
  arm(s,e,hand);dumbbell(hand,Math.PI/2-angle);
 }
});
})();

;
// Vistas laterais, com os pontos de contacto fixos no chão ou no aparelho.
(()=>{'use strict';
const {register}=window.FocoWorkoutMotion;
const metal='#63897b', edge='#96bcaa', pad='#35574e', trim='#b4ddca';
const pt=([x,y],r,a)=>[x+r*Math.cos(a),y+r*Math.sin(a)];
const mix=(a,b,f)=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
const smooth=f=>{f=Math.min(1,Math.max(0,f));return f*f*(3-2*f)};
const shoulder=(h,tilt)=>pt(h,50,tilt-Math.PI/2);
const side=(d,h,a,tip,rear=false)=>d.leg(h,d.joint(h,a,41,40,-1),a,tip,rear);
function reach(d,s,hand,rear=false,dir=1){
 d.arm(s,d.joint(s,hand,28,26,dir),hand,rear);
}
function pair(d,h,k,a,tip){
 const far=v=>d.offset(v,10,-2);
 d.leg(far(h),far(k),far(a),far(tip),true);
 d.leg(h,k,a,tip);
}
function grasp(d,s){
 const hand=d.offset(s,27,6);
 reach(d,d.offset(s,5,0),d.offset(hand,6,0),true);
 reach(d,s,hand);
}
function stool(d,x,y,w,back=false){
 for(const i of [x+6,x+w-12])d.box(i,y+6,7,193-y,2,metal);
 if(back){
  d.line([x+5,y+5],[x+1,y-50],metal,7);
  d.line([x+1,y-52],[x+3,y-28],edge,11);
 }
 d.box(x,y,w,9,3,edge);
 d.box(x+3,y+1,w-6,2,1,trim);
}
function rail(d,x,y){
 d.box(x-13,192,27,7,3,metal);
 d.box(x-4,y,8,194-y,3,metal);
 d.box(x-13,y-4,27,8,4,edge);
}
function pack(d,h,s){
 const {c}=d;
 c.save();c.translate(...s);c.rotate(Math.atan2(s[0]-h[0],h[1]-s[1]));
 d.backpack([-22,-5],.92);
 d.line([-21,6],[-8,-5],pad,5);
 d.line([-8,-5],[2,14],pad,5);
 d.line([2,14],[-16,29],pad,5);
 c.restore();
}

register(['Goblet squat','Chair squat','Sit-to-stand','Squat com mochila','Squat'],(d,name,p)=>{
 const sit=name==='Sit-to-stand',chair=sit||name==='Chair squat';
 const bend=sit?1-p:p;
 const ankle=[179,193],k=pt(ankle,40,-Math.PI/2+.065+.35*bend);
 const h=pt(k,41,-Math.PI/2-.12-(chair?1.39:1.55)*bend);
 const s=shoulder(h,.045+(sit ? .29 : .48)*bend+(sit ? .26*Math.sin(Math.PI*bend) : 0));
 if(chair)stool(d,114,169,61,true);
 pair(d,h,k,ankle,[198,193]);
 d.torso(h,s);
 if(name==='Squat com mochila')pack(d,h,s);
 if(name==='Goblet squat'){
  const hand=d.offset(s,24,7);
  reach(d,d.offset(s,6,0),d.offset(hand,6,0),true);
  d.dumbbell(d.offset(hand,2,6),Math.PI/2);
  reach(d,s,hand);
 }else if(name==='Squat com mochila')grasp(d,s);
 else{
  const hand=pt(s,53,1.3*(1-bend)+.035);
  reach(d,d.offset(s,6,-2),d.offset(hand,6,-2),true);
  reach(d,s,hand);
 }
});

register(['Reverse lunge','Supported reverse lunge','Supported split squat','Bulgarian split squat'],(d,name,p)=>{
 const fixed=name.endsWith('split squat'),supported=name.startsWith('Supported'),elevated=name==='Bulgarian split squat';
 // Na passada o pé de trás recua antes da descida. Nas duas variantes de
 // agachamento unilateral mantém o mesmo apoio durante a repetição.
 const step=fixed?1:smooth(p/.54),bend=fixed?p:smooth((p-.2)/.8);
 const h=[205-14*step-9*bend,113+4*step+34*bend];
 const s=shoulder(h,.05+.25*bend);
 const lift=fixed?0:Math.sin(Math.PI*step)*12;
 const back=elevated?[120,149]:[195-57*step,191-15*step-lift];
 const toe=elevated?[105,157]:[213-66*step,193-lift];
 if(elevated)stool(d,73,163,53);
 if(supported)rail(d,248,99);
 side(d,h,back,toe,true);
 side(d,h,[211,193],[230,193]);
 d.torso(h,s);
 if(supported){
  reach(d,d.offset(s,6,1),[247,94],true);
  reach(d,s,d.offset(h,8,-11));
 }else grasp(d,s);
});

register(['Low step-up','Step-up','Step-up com mochila'],(d,name,p)=>{
 const low=name==='Low step-up',height=low?18:35,y=199-height;
 const {c}=d;
 c.save();c.translate(180,199);c.scale(.84,.84);c.translate(-180,-199);
 d.box(181,y,86,height,3,metal);
 d.box(187,y+5,74,height-8,2,pad);
 d.box(179,y,90,5,2,edge);
 const h=[167+32*p,115-(height+3)*p],s=shoulder(h,.34-.30*p);
 // A perna livre sobe antes de passar a aresta do degrau.
 const travel=smooth((p-.23)/.77),raise=Math.sin(Math.PI*p)*21;
 const heel=[144+67*travel,193-height*p-raise];
 side(d,h,heel,d.offset(heel,18,0),true);
 side(d,h,[199,y-6],[218,y-6]);
 d.torso(h,s);
 if(name==='Step-up com mochila')pack(d,h,s);
 const elbow=d.offset(s,-13+28*p,24),hand=d.offset(elbow,22,-9-5*p);
 d.arm(d.offset(s,5,-2),d.offset(s,16-26*p,21),d.offset(s,39-28*p,8),true);
 d.arm(s,elbow,hand);
 c.restore();
});

register(['Single-leg stance com apoio','Calf raise'],(d,name,p)=>{
 const stance=name.startsWith('Single-leg'),toe=[194,193];
 const a=pt(toe,19,Math.PI+(stance?0:.61*p));
 const h=d.offset(a,stance?0:3*p,-79),s=shoulder(h,.04);
 if(stance){
  rail(d,224,97);
  side(d,h,a,toe,true);
  const k=pt(h,41,Math.PI/2-.33-.67*p),foot=pt(k,40,Math.PI/2+.52*p);
  d.leg(h,k,foot,d.offset(foot,18,0));
 }else pair(d,h,d.offset(a,6,-40),a,toe);
 d.torso(h,s);
 if(stance)reach(d,d.offset(s,6,0),[224,92],true);
 reach(d,s,d.offset(s,11,52));
});

register(['Romanian deadlift','Backpack deadlift','Single-leg Romanian deadlift'],(d,name,p)=>{
 const single=name.startsWith('Single-leg'),bag=name.startsWith('Backpack');
 const ankle=[176,193],k=pt(ankle,40,-Math.PI/2+.045+(bag ? .18 : .065)*p);
 const h=pt(k,41,-Math.PI/2-.11-(bag ? .94 : single ? .43 : .64)*p);
 const s=shoulder(h,.04+(single?1.3:bag?1:1.12)*p);
 if(single){
  const a=Math.PI/2+.045+1.24*p;
  const back=pt(h,78,a),tip=pt(back,18,a-Math.PI/2);
  d.leg(h,pt(h,40,a-.075),back,tip,true);
  d.leg(h,k,ankle,[195,193]);
 }else pair(d,h,k,ankle,[195,193]);
 d.torso(h,s);
 const hand=[s[0]+(bag?22:14)*(1-p)+(bag?12:0)*p,s[1]+(bag?48:51)];
 const other=d.offset(hand,8,-2);
 if(bag)d.backpack(d.offset(hand,3,0),.78);
 else if(!single)d.dumbbell(other);
 reach(d,d.offset(s,6,-2),other,true);
 if(!bag&&!single)d.dumbbell(hand);
 reach(d,s,hand);
});

// Máquinas de extensão e flexão. O rolo acompanha a perna em torno do joelho.
register(['Leg extension','Seated leg curl'],(d,name,p)=>{
 const curl=name==='Seated leg curl',bend=curl?p:1-p;
 const h=[145,139],s=shoulder(h,-.19),k=[186,139],angle=.07+1.65*bend;
 const a=pt(k,40,angle),tip=pt(a,18,angle-Math.PI/2);
 const roller=pt(pt(k,33,angle),11,angle+(curl?1:-1)*Math.PI/2);
 d.box(102,191,136,8,4,metal);
 d.line([143,191],[143,154],metal,11);
 d.line([120,149],[108,82],metal,9);
 d.line([125,145],[115,87],pad,15);
 d.box(114,151,72,10,5,edge);
 d.line([149,190],k,metal,8);
 pair(d,h,k,a,tip);
 d.torso(h,s);
 if(curl)d.line([155,123],[176,123],edge,10);
 d.line(k,roller,metal,6);
 for(const center of [k,roller]){
  d.ellipse(center,8,8,edge);
  d.ellipse(center,5,5,pad);
  d.ellipse(center,2,2,trim);
 }
 d.line([129,157],[143,141],metal,6);
 d.line([136,141],[155,141],edge,7);
 reach(d,s,[145,137]);
});

register(['Leg press'],(d,name,p)=>{
 const h=[137,157],s=shoulder(h,-.77),a=[176+29*p,137-22*p],toe=d.offset(a,-10,-16);
 const k=d.joint(h,a,42,40,-1),base=d.offset(a,7,-4);
 d.box(66,191,208,8,4,metal);
 d.line([134,194],[273,87],metal,10);
 d.line([270,91],[270,193],metal,9);
 d.line([140,183],[77,118],metal,12);
 d.line([129,169],[81,116],edge,14);
 d.line([136,174],[167,155],pad,11);
 d.line(base,d.offset(base,18,19),metal,9);
 d.line(d.offset(base,-27,-34),d.offset(base,13,16),edge,9);
 d.ellipse(d.offset(base,17,19),8,8,pad);
 d.ellipse(d.offset(base,17,19),4,4,trim);
 d.leg(d.offset(h,-5,-5),d.offset(k,-5,-5),d.offset(a,-5,-5),d.offset(toe,-5,-5),true);
 d.torso(h,s);
 d.leg(h,k,a,toe);
 d.line([100,176],[118,157],metal,7);
 d.line([111,157],[126,157],edge,6);
 reach(d,s,[118,155]);
});

register(['Cable kickback'],(d,name,p)=>{
 const h=[166,115],s=shoulder(h,.66),a=pt(h,77,Math.PI/2+.15+.71*p);
 const cuff=mix(h,a,.87);
 d.box(223,191,65,8,3,metal);
 d.box(252,56,22,138,4,metal);
 d.box(256,64,14,115,3,pad);
 for(let i=0;i<5;i++)d.box(249,173-8*i-17*p,28,6,2,edge);
 d.line([228,94],[252,94],edge,7);
 d.line([228,111],[252,111],edge,7);
 d.line([239,94],[239,111],pad,9);
 d.line(cuff,[247,180],trim,1.7);
 d.ellipse([247,180],8,8,pad);d.ellipse([247,180],4,4,edge);
 side(d,h,[177,193],[196,193],true);
 d.leg(h,pt(h,40,Math.PI/2+.01+.71*p),a,pt(a,18,.06+.69*p));
 d.ellipse(cuff,8,6,pad,.7*p);d.ellipse(cuff,4,3,edge);
 d.torso(h,s);
 reach(d,d.offset(s,4,-3),[238,96],true);
 reach(d,s,[239,109]);
});

register(['Banded hip abduction'],(d,name,p)=>{
 const h=[169,112],s=[168,62],a=[158,193],thigh=[158,113];
 const raised=[179,113],free=pt(raised,79,Math.PI/2-.085-.56*p);
 rail(d,112,96);
 d.leg(thigh,[158,153],a,[146,193],true);
 d.leg(raised,mix(raised,free,.51),free,d.offset(free,14,1));
 d.torso(h,s,true);d.head([168,39]);
 reach(d,[151,63],[113,91],true,-1);
 reach(d,[185,63],[184,105],false,-1);
 // A banda estica com a abdução e permanece acima de ambos os joelhos.
 const outer=d.offset(mix(raised,free,.37),8,0);
 d.line([151,143],outer,'#263f39',9);
 d.line([151,143],outer,'#efc985',5);
});
})();

;
// Demonstrações de perfil e, para os braços em decúbito ventral, vistas de cima.
(()=>{'use strict';
const register=(names,draw)=>window.FocoWorkoutMotion.register(names,draw);
const ray=([x,y],length,angle)=>[x+length*Math.cos(angle),y+length*Math.sin(angle)];
const mix=([x,y],[u,v],p)=>[x+(u-x)*p,y+(v-y)*p];
const backSkin='#a87960';
function sideHead({c,head},center,angle){
 c.save();c.translate(...center);c.rotate(Math.PI/2+angle);
 head([0,0]);c.restore();
}
// Nas pontes no chão, a cabeça fica apoiada mesmo quando o tronco roda.
function supine(d,hip,s){
 const {ellipse,offset,torso,line,skin}=d;
 const center=[s[0]-26,185],at=(x,y)=>offset(center,x,y);
 torso(hip,s,true);
 line(offset(s,-4,1),at(9,-1),'#cd906a',11);
 ellipse(center,14,11,skin);
 ellipse(at(6,-4),8,6,skin);
 ellipse(at(-1,-10),2.5,2.4,skin);
 ellipse(at(-1,5),14,8,'#352c28');
 ellipse(at(-10,1),6,9,'#352c28');
 ellipse(at(3,0),4,3.8,'#d79874');
 ellipse(at(-5,-6),1.2,1.1,'#362f29');
 line(at(5,-9),at(7,-9),'#aa6951',1.1);
}

register(['Wall push-up','Close-grip wall push-up'],(d,name,p)=>{
 const {line,box,arm,leg,torso,joint,offset,skin}=d;
 const close=name==='Close-grip wall push-up';
 const ankle=[127,191],angle=-1.164+.24*p;
 const hip=ray(ankle,88,angle),knee=ray(ankle,44,angle),s=ray(ankle,145,angle);
 box(253,16,12,183,3,'#567869');
 line([252,18],[252,197],'#9fbeb2',3);
 // A segunda mão está mais afastada no apoio normal. Na pega estreita,
 // os cotovelos passam junto às costelas.
 function push(rear){
  const shoulder=rear?offset(s,3,-2):s;
  const hand=[247,rear?(close?77:63):83];
  const elbow=joint(shoulder,hand,34,34,1);
  arm(shoulder,elbow,hand,rear);
  line(hand,offset(hand,0,-12),rear?backSkin:skin,7);
 }
 leg(offset(hip,5,0),offset(knee,8,0),offset(ankle,12,-2),[157,189],true);
 push(true);
 leg(hip,knee,ankle,[146,191]);torso(hip,s);
 push(false);
});

register(['Push-up no chão','Long-lever plank'],(d,name,p)=>{
 const {offset,line,arm,leg,torso,joint,skin}=d;
 const plank=name==='Long-lever plank';
 const a=plank?-.114+.009*p:-.328+.281*p;
 const ankle=[62,177],s=ray(ankle,172,a),hip=ray(ankle,105,a);
 function support(rear){
  const dx=rear?9:0;
  const shoulder=offset(s,dx,0);
  const hand=[(plank?290:227)+dx,193];
  const elbow=plank?[256+dx,193]:joint(shoulder,hand,36,36,1);
  arm(shoulder,elbow,hand,rear);
  line(hand,offset(hand,11,2),rear?backSkin:skin,7);
 }
 support(true);
 leg(hip,ray(ankle,52,a),ankle,[76,192]);torso(hip,s);
 support(false);
});

register(['Side Plank'],(d,name,p)=>{
 const {offset,arm,leg,torso,skin,line}=d;
 const ankle=[73,184],angle=-.19+.008*p;
 const hip=ray(ankle,104,angle),s=ray(ankle,171,angle);
 const knee=ray(ankle,52,angle);
 leg(offset(hip,0,-7),offset(knee,0,-8),offset(ankle,0,-9),[89,179],true);
 arm(offset(s,2,9),[s[0]+2,193],[s[0]+36,193],true);
 line([s[0]+36,193],[s[0]+47,193],backSkin,8);
 leg(hip,knee,ankle,[89,192]);
 torso(hip,s,true);
 sideHead(d,ray(s,24,angle),angle);
 const top=offset(s,0,-10);
 arm(top,offset(top,0,-34),offset(top,0,-66));
 line(offset(top,0,-66),offset(top,1,-77),skin,7);
});

register(['Glute bridge','Single-leg glute bridge','Heel-dig glute bridge','Hip thrust'],(d,name,p)=>{
 const {offset,line,box,arm,leg,torso,skin,joint,dumbbell}=d;
 const bench=name==='Hip thrust',heelDig=name==='Heel-dig glute bridge';
 const single=name==='Single-leg glute bridge';
 const shift=bench?24:single?16:heelDig?25:32;
 const s=bench?[106+shift,133]:[98+shift,178];
 // As omoplatas e o calcanhar mantêm-se apoiados. A anca descreve um
 // arco em torno do apoio, chegando à linha do joelho na extensão.
 const angle=bench?.7*(1-p):.075-(heelDig?.383:.405)*p;
 const hip=ray(s,68,angle);
 const ankle=[(bench?227:heelDig?230:212)+shift,192];
 if(bench){
  box(42+shift,149,77,12,4,'#86a99c');
  for(const x of [49,101])box(x+shift,161,10,38,2,'#567869');
 }
 function planted(rear){
  const foot=rear?offset(ankle,8,-2):ankle;
  const origin=rear?offset(hip,4,-2):hip;
  const knee=joint(origin,foot,heelDig?55:53,bench?59:55,-1);
  const toes=heelDig?offset(foot,12,-17):offset(foot,19,0);
  leg(origin,knee,foot,toes,rear);
 }
 if(single){
  const knee=ray(hip,53,-.94);
  const ankle=ray(knee,52,-.88);
  leg(hip,knee,ankle,offset(ankle,-5,-16),true);
 }else planted(true);
 if(bench)torso(hip,s);else supine(d,hip,s);
 planted(false);
 if(bench){
  const load=offset(hip,0,-16);
  const grip=offset(load,-5,1);
  arm(s,joint(s,grip,35,34,1),grip);
  dumbbell(load);
  line(offset(grip,2,-3),offset(grip,2,3),skin,7);
 }else{
  arm(s,[130+shift,190],[164+shift,193]);
  line([164+shift,193],[177+shift,194],skin,7);
 }
});

register(['Side-lying hip abduction','Side-lying hip abduction com banda'],(d,name,p)=>{
 const {offset,line,leg,torso,arm,skin}=d;
 const hip=[171,176],s=[237,168],face=[262,171];
 const lowerKnee=[117,185],upperHip=offset(hip,0,-9);
 const angle=Math.PI+.07+.62*p;
 const knee=ray(upperHip,53,angle),ankle=ray(upperHip,105,angle);
 arm(offset(s,0,9),[273,190],[302,191],true);
 line([302,191],[314,191],backSkin,8);
 leg(hip,lowerKnee,[65,186],[49,191],true);
 torso(hip,s,true);sideHead(d,face,.1);
 leg(upperHip,knee,ankle,ray(ankle,17,angle-.59));
 if(name.endsWith('com banda')){
  const low=mix(hip,lowerKnee,.72),high=mix(upperHip,knee,.72);
  line(offset(low,0,8),offset(high,0,-9),'#194d4c',12);
  line(offset(low,0,8),offset(high,0,-9),'#61cbbd',8);
  line(offset(low,2,8),offset(high,2,-9),'#a7f3e5',1.6);
 }
 arm(offset(s,-3,0),[204,155],[191,193]);
 line([191,193],[203,194],skin,7);
});

register(['Bird dog','Bird dog com pausa','Quadruped hip extension'],(d,name,p,t)=>{
 const {offset,line,leg,arm,torso,skin}=d;
 const bent=name==='Quadruped hip extension';
 const reach=name==='Bird dog com pausa'?Math.min(1,p*1.52):p;
 const side=Math.floor(t/3.6)%2===0;
 const hip=[173,137],s=[237,133];
 function lower(rear){
  const a=rear?offset(hip,6,-1):hip;
  const q=rear===side?reach:0;
  const knee=ray(a,54,Math.PI/2+q*Math.PI/2);
  const foot=ray(knee,51,Math.PI+(bent?q*Math.PI/2:0));
  leg(a,knee,foot,ray(foot,17,Math.PI-(bent?0:.06*q)),rear);
 }
 function upper(rear){
  const a=rear?offset(s,10,0):s;
  const q=!bent&&rear!==side?reach:0;
  const angle=(1-q)*Math.PI/2-.07*q;
  const hand=ray(a,60,angle);
  arm(a,ray(a,31,angle),hand,rear);
  line(hand,offset(hand,12,1),rear?backSkin:skin,7);
 }
 lower(true);upper(true);torso(hip,s);lower(false);upper(false);
});

register(['Prone pull-down','Prone W raise'],(d,name,p)=>{
 const {offset,ellipse,leg,torso,arm,line}=d;
 const w=name==='Prone W raise',hip=[171,104],s=[237,104];
 // Visão superior. No W o desenho dos braços mantém-se durante a
 // elevação e a distância à sombra indica a altura das mãos.
 for(const side of [-1,1]){
  const h=offset(hip,0,8*side),k=[120,104+side*12],a=[69,104+side*15];
  leg(h,k,a,offset(a,-17,side*3));
 }
 torso(hip,s,true);
 ellipse([261,104],14,12,'#352c28');
 ellipse([271,104],6,9,'#352c28');
 for(const side of [-1,1]){
  ellipse([259,104+side*11],4,2.6,'#cd906a');
  const a=offset(s,0,14*side);
  function points(lift){
   const e=ray(a,35,side*(w?2.05+.23*lift:.32+1.98*p));
   const hand=ray(e,w?33-3*lift:33,side*(w?.69+.2*lift:.17+.47*p));
   if(w){e[1]-=5*lift;hand[1]-=7*lift}
   return [e,hand];
  }
  const [e,hand]=points(p);
  if(w){
   const [low,far]=points(0);
   line(a,offset(low,1,2+6*p),'#081c15a0',14);
   line(offset(low,1,2+6*p),offset(far,1,2+9*p),'#081c15a0',11);
  }
  arm(a,e,hand);
  line(hand,ray(hand,10,side*(w?.8:.17+.47*p)),d.skin,7);
 }
});

register(['Dead bug','Dead bug com pernas estendidas'],(d,name,p,t)=>{
 const {offset,line,leg,arm,skin}=d;
 const straight=name.endsWith('pernas estendidas'),side=Math.floor(t/3.6)%2===0;
 const s=[121,176],hip=[187,178];
 // Estender apenas o braço e a perna opostos e alternar no regresso.
 function lower(rear){
  const a=rear?offset(hip,8,-2):hip,q=rear===side?p:0;
  const knee=ray(a,52,-Math.PI/2+.065+1.32*q);
  const shin=straight?-Math.PI/2+.065+1.32*q:-.06+.20*q;
  const ankle=ray(knee,51,shin);
  leg(a,knee,ankle,ray(ankle,17,shin-1.05),rear);
 }
 function upper(rear){
  const a=rear?offset(s,-9,-2):s,q=rear!==side?p:0;
  const angle=-Math.PI/2-1.45*q;
  const hand=ray(a,67,angle);
  arm(a,ray(a,34,angle),hand,rear);
  line(hand,ray(hand,11,angle),rear?backSkin:skin,7);
 }
 lower(true);upper(true);supine(d,hip,s);lower(false);upper(false);
});
})();

;
// Recuperação, movimento contínuo e fases da bicicleta.
(()=>{'use strict';
const {register}=window.FocoWorkoutMotion;
const point=([x,y],r,a)=>[x+r*Math.cos(a),y+r*Math.sin(a)];
const edge='#88a89d',metal='#5c8073',dark='#354f46';
function mat(d){d.box(54,194,252,6,3,metal)}
register(['Easy Walk','Comfortable Walk','March in Place','Brisk March in Place',"Farmer's Carry"],(d,name,p,t)=>{
 const {leg,arm,joint,offset,torso,line,box}=d;
 const carry=name.includes('Carry'),march=name.includes('March');
 const a=t*(name.includes('Brisk')?5.7:march?4.7:3.75),swing=Math.sin(a);
 const h=[173,111+2*Math.cos(2*a)],s=offset(h,2,-54);
 function side(sign){
  const rear=sign<0, lift=Math.max(0,sign*Math.cos(a)), shift=sign*swing;
  const hip=offset(h,rear?6:0,rear?-2:0);
  const ankle=offset(hip,march?lift*16:shift*27,187-hip[1]-lift*(march?31:15)-(rear?3:0));
  const knee=joint(hip,ankle,41,40,-1);
  leg(hip,knee,ankle,offset(ankle,18,3+lift*6),rear);
  const shoulder=offset(s,rear?6:0,0);
  const elbow=point(shoulder,29,Math.PI/2+shift*(carry?.11:.53));
  const hand=point(elbow,27,(carry?1.52:1.04)+shift*(carry?.08:.51));
  if(carry){
   const [x,y]=hand;
   line([x-9,y+8],hand,edge,3);line([x+9,y+8],hand,edge,3);
   box(x-14,y+7,28,30,5,rear?dark:metal);box(x-11,y+11,22,4,2,edge);
  }
  arm(shoulder,elbow,hand,rear);
 }
 side(-1);torso(h,s);side(1);
});
register(['Bicicleta · aquecimento','Bicicleta · intervalos','Bicicleta · retorno à calma'],(d,name,p,t)=>{
 const {arm,leg,torso,ellipse,line,box,joint,offset}=d;
 const a=t*(name.endsWith('intervalos')?7:name.endsWith('aquecimento')?4.5:3.6);
 const h=[141,94],s=[180,56],pedal=[175,156];
 line([122,193],[237,193],edge,9);
 line([141,107],[173,193],metal,9);line([132,173],[223,144],metal,10);
 line([211,99],[233,191],edge,8);line([202,98],[232,88],metal,8);
 line([132,173],[118,193],metal,8);box(119,103,43,9,4,edge);
 ellipse([223,157],29,29,metal);ellipse([223,157],22,22,dark);
 ellipse(pedal,14,14,edge);
 function ride(rear){
  const foot=point(pedal,24,a+(rear?Math.PI:0)),ankle=offset(foot,-12,-6);
  line(pedal,offset(foot,0,6),edge,5);line(offset(foot,-13,6),offset(foot,10,6),metal,5);
  leg(h,joint(h,ankle,46,46,-1),ankle,offset(foot,5,0),rear);
 }
 ride(true);torso(h,s);ride(false);arm(s,[191,86],[218,92]);
});
register(['Diaphragmatic Breathing','Towel Hamstring Stretch'],(d,name,p)=>{
 const {leg,torso,arm,line,offset}=d;
 mat(d);
 const stretch=name.startsWith('Towel'),h=[180,177],s=[116,177-(stretch?0:3*p)];
 leg(h,[216,132],[257,186],[275,187],true);
 if(stretch){
  const knee=point(h,46,-1.23-.13*p),ankle=point(knee,44,-1.32-.12*p),toe=offset(ankle,-13,-13);
  leg(h,knee,ankle,toe);
  const hand=[168,151-6*p];
  line(hand,offset(ankle,-4,-10),edge,6);line(offset(ankle,-4,-10),offset(ankle,4,-4),edge,6);
  torso(h,s);arm(s,[143,163],hand);line(hand,offset(hand,-4,8),edge,5);
 }else{
  leg(h,[222,134],[266,189],[283,190]);torso(h,s);
  arm(s,[136,185],[158,159-4*p]);
 }
});
register(['Cat-Camel'],(d,name,p)=>{
 const {line,arm,offset,ellipse,mint,c}=d;
 mat(d);
 const h=[143,98],s=[218,100],k=[145,184],a=[94,184];
 line([151,104],[154,181],'#a87960',13);line([154,181],[108,181],'#a87960',13);
 line(k,a,'#eab68c',13);line(a,[77,185],'#dbebe2',12);
 // Alongar a coluna entre os dois apoios sem deslocar as mãos.
 const curve=125-59*p;
 line(h,k,'#eab68c',15);line(h,[144,136],'#507765',24);
 ellipse(h,16,15,'#507765');
 c.beginPath();c.moveTo(...h);c.quadraticCurveTo(181,curve,...s);
 c.lineWidth=28;c.strokeStyle=mint;c.stroke();
 const neck=offset(s,18,3+11*p);
 line(s,neck,'#cd906a',11);
 c.save();c.translate(...neck);c.rotate(.45+.92*p);
 ellipse([7,3],13,12,'#eab68c');ellipse([8,-3],14,8,'#352c28');
 ellipse([13,9],1.2,1.2,'#352c28');ellipse([16,13],3,2,'#eab68c');c.restore();
 arm(s,[216,141],[215,189]);line([215,189],[230,189],'#eab68c',7);
});
register(['Hip Flexor Stretch','Supported Deep Squat'],(d,name,p)=>{
 const {arm,leg,joint,torso,box,line,offset}=d;
 if(name.startsWith('Hip')){
  mat(d);
  const h=[160+7*p,136+4*p],s=offset(h,0,-59);
  leg(h,[210,132],[217,187],[235,189],true);
  leg(h,[136,184],[84,184],[68,185]);
  torso(h,s);arm(s,offset(s,10,33),[204,127]);
 }else{
  const h=[150,143+6*p],s=offset(h,26,-48);
  box(222,94,12,105,4,metal);box(212,91,48,9,4,edge);
  leg(offset(h,8,-3),[206,137],[180,186],[200,187],true);
  leg(h,[196,133],[168,190],[188,191]);torso(h,s);
  arm(s,joint(s,[226,88],30,29,1),[226,88]);
 }
});
register(['90/90 Hip Stretch'],(d,name,p)=>{
 const {arm,leg,torso,head,offset}=d;
 mat(d);
 const h=[174,150],s=offset(h,10*p,-58+3*p);
 leg([184,154],[241,153],[279,119],[293,121],true);
 leg([165,155],[125,182],[180,185],[197,177]);
 torso(h,s,true);head(offset(s,0,-23),1.08);
 arm(offset(s,-15,0),[127,119],[107,160]);
 arm(offset(s,15,0),[217,117],[230,158]);
});
register(['Side-Lying Thoracic Rotation'],(d,name,p)=>{
 const {arm,leg,torso,offset,ellipse,box}=d;
 // Vista superior. O braço abre e as pernas ficam sobrepostas.
 box(45,28,270,156,9,dark);
 const h=[185,95],s=[120,95];
 leg(h,[219,139],[265,110],[283,118],true);
 leg(h,[213,146],[261,117],[278,125]);
 arm(s,[120,133],[120,170],true);torso(h,s);
 const a=Math.PI*(.5-p);
 const elbow=point(s,33,a),hand=point(s,64,a);
 arm(s,elbow,hand);
});
register(['Wall Chest Stretch'],(d,name,p)=>{
 const {arm,leg,torso,head,offset,box,line}=d;
 const h=[173,114],s=[167-4*p,63];
 box(250,16,9,183,3,metal);line([248,17],[248,197],edge,2);
 leg([180,114],[193,148],[198,187],[214,189],true);
 leg([167,114],[152,152],[145,189],[131,190]);
 torso(h,s,true);head(offset(s,0,-23));
 arm(offset(s,-13,2),[129,91],[134,122]);
 arm(offset(s,16,2),[216,75],[245,59]);line([245,59],[245,46],d.skin,7);
});
register(['Shoulder Circles','Gentle Neck Mobility'],(d,name,p,t)=>{
 const {c,arm,head,torso,offset,leg}=d;
 const neck=name.startsWith('Gentle'),a=t*1.95;
 const h=[180,115],s=[180,59];
 leg([172,115],[161,151],[157,188],[142,190]);
 leg([188,115],[199,151],[203,188],[218,190]);
 torso(h,s,true);
 c.save();c.translate(180,48);if(neck)c.rotate(.24*Math.sin(a/2));
 head([0,-14],1.1);c.restore();
 for(const sign of [-1,1]){
  const shoulder=offset(s,sign*(18+(neck?0:5*Math.cos(a))),neck?3:3+7*Math.sin(a));
  const elbow=offset(shoulder,sign*8,30),hand=offset(elbow,sign*2,28);
  arm(shoulder,elbow,hand);
 }
});
})();
