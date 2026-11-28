// main.js - plays a video of frames recorded from the original 303.EXE under emulation (assets/video.webm, on the MODULE timeline) over GARLIC.PAK (PTM) via libopenmpt.
const $=id=>document.getElementById(id),cvs=$('c'),ctx=cvs.getContext('2d');
const OFF=+(new URLSearchParams(location.search).get('off')||0);   // picture-vs-music offset in s (sync is calibrated by eye, see README)
const dur=244.87,v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';v.src=URL.createObjectURL(await (await fetch('assets/video.webm')).blob());   // blob: seeking works even on servers without Range (python http.server)
// Recompiled part: frames 1..5207 (all but frame 0, ~2..245 s) are computed in a worker by the static recompile of 303.EXE (web/recompile); the recorded video only covers frame 0 and the lead-in (and is the fallback until a frame is computed).
// Frames are kept deflate-compressed (CompressionStream, ~0.5x of the 64000 B indices; 5207 raw frames would be 333 MB) and only a window around the playhead is inflated (DEC), so seek keeps working over the whole range.
const RC={fr:[],pal:[],mt:await (await fetch('recompile/mt.json')).json(),n:0,bytes:0},DEC=new Map(),busy=new Set();let useRC=true,rcShown=-1,lastPal=null;const rcImg=ctx.createImageData(320,200);
const zip=async(fr,fmt,mode)=>{const s=new Blob([fr]).stream().pipeThrough(new (mode?CompressionStream:DecompressionStream)(fmt));return new Uint8Array(await new Response(s).arrayBuffer());};
const store=async(k,fr,pal)=>{if(lastPal&&lastPal.every((v,i)=>v===pal[i]))pal=lastPal;else lastPal=pal;RC.pal[k]=pal;const z=await zip(fr,'deflate-raw',true);RC.fr[k]=z;RC.bytes+=z.length;RC.n=Math.max(RC.n,k);};
const want=k=>{if(k<1||!RC.fr[k]||DEC.has(k)||busy.has(k))return;busy.add(k);zip(RC.fr[k],'deflate-raw',false).then(f=>{DEC.set(k,f);busy.delete(k);});};
const rcFrame=t=>{if(t<RC.mt[1])return -1;let lo=1,hi=RC.mt.length-1;if(t>=RC.mt[hi]+0.04)return -1;while(lo<hi){const m=(lo+hi+1)>>1;if(RC.mt[m]<=t)lo=m;else hi=m-1;}return lo;};
try{const w=new Worker('recompile/worker.js',{type:'module'});w.onmessage=e=>{const m=e.data;if(m.k)store(m.k,m.fr,m.pal);};w.onerror=e=>console.error('recompile worker',e);}catch(e){console.error(e);}
const draw=sec=>{const t=Math.max(0,Math.min(dur,sec+OFF));if(playing){if(v.paused)v.play().catch(()=>{});if(Math.abs(v.currentTime-t)>0.2)v.currentTime=t;}
  else{if(!v.paused)v.pause();if(Math.abs(v.currentTime-t)>0.01)v.currentTime=t;}
  const k=useRC?rcFrame(t):-1;
  if(k>0){for(let j=k;j<k+40;j++)want(j);for(const j of DEC.keys())if(j<k-8||j>k+80)DEC.delete(j);}
  if(k>0&&DEC.has(k)){const f=DEC.get(k),p=RC.pal[k],im=rcImg.data;for(let i=0;i<64000;i++){const c=f[i]*3,o=i*4;im[o]=p[c]*255/63;im[o+1]=p[c+1]*255/63;im[o+2]=p[c+2]*255/63;im[o+3]=255;}ctx.putImageData(rcImg,0,0);rcShown=k;return;}
  rcShown=-1;if(v.readyState>=2)ctx.drawImage(v,0,0,320,200);};
let playing=false,tBase=0,wall0=0,cp=null,ac=null,buf=null,ended=false,seekAt=-1,started=false,muted=false;
const now=()=>performance.now()/1000,cur=()=>playing?Math.min(dur,tBase+(now()-wall0)):tBase;
const fmt=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
async function initAudio(){
  const {ChiptuneJsPlayer}=await import('./vendor/chiptune3.js');
  ac=new AudioContext();cp=new ChiptuneJsPlayer({context:ac,repeatCount:0,interpolationFilter:8});
  cp.gain.gain.value=0.65;cp.gain.connect(ac.destination);   // libopenmpt float peaks at 1.48 with the vocals: -3.7 dB avoids hard clipping in the browser output
  await new Promise(r=>cp.onInitialized(r));
  buf=await (await fetch('assets/music.ptm')).arrayBuffer();
  cp.onProgress(m=>{window.apos=m.pos;window.apos_at=now();if(!playing||now()-seekAt<0.15)return;const p=m.pos-((ac.outputLatency||0)+(ac.baseLatency||0));if(Math.abs(p-cur())>0.05){tBase=Math.max(0,p);wall0=now();}});
  cp.onEnded(()=>{playing=false;ended=true;tBase=dur;sync();});cp.play(buf);
}
function sync(){$('pp').textContent=playing?'Pause':'Play';}
async function play(){
  if(!started){started=true;$('go').remove();const t0=tBase;await initAudio().catch(e=>console.error(e));tBase=t0;if(t0>0&&cp){seekAt=now();cp.setPos(t0);}}
  else if(cp&&ended){ended=false;tBase=0;cp.play(buf);}else if(cp)cp.unpause();
  if(tBase>=dur-0.05)seek(0);playing=true;wall0=now();ac&&ac.resume();sync();
}
function pause(){if(!playing)return;tBase=cur();playing=false;cp&&cp.pause();sync();}
function seek(t){t=Math.max(0,Math.min(dur-0.01,t));tBase=t;wall0=now();seekAt=now();cp&&cp.setPos(t);draw(t);}
const toggle=()=>playing?pause():play();
$('pp').onclick=toggle;$('go').onclick=()=>play();$('b10').onclick=()=>seek(cur()-10);$('f10').onclick=()=>seek(cur()+10);
$('fs').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen();
const sk=$('seek');let drag=false;sk.oninput=()=>seek(sk.value/10);sk.onpointerdown=()=>{drag=true;};addEventListener('pointerup',()=>{drag=false;});
$('rcb').onclick=()=>{useRC=!useRC;};cvs.ondblclick=()=>$('fs').click();
addEventListener('keydown',e=>{const k=e.key,big=e.shiftKey?10:5;
  if(e.target===sk&&(k==='ArrowLeft'||k==='ArrowRight'))e.preventDefault();
  if(k===' '){e.preventDefault();toggle();}else if(k==='ArrowLeft')seek(cur()-big);else if(k==='ArrowRight')seek(cur()+big);
  else if(k==='Home')seek(0);else if(k==='End')seek(dur-1);else if(k==='f'||k==='F')$('fs').click();
  else if(k==='m'||k==='M'){muted=!muted;cp&&cp.setVol(muted?0:1);}});
function loop(){const t=cur();if(!drag)sk.value=Math.round(t*10);$('tm').textContent=fmt(t)+' / '+fmt(dur);$('rc').textContent=(useRC?'recompiled frames: '+RC.n+'/'+(RC.mt.length-1)+' computed ('+(RC.bytes/1048576).toFixed(0)+' MB compressed)':'recompile off')+(rcShown>0?' - showing recompile frame '+rcShown:' - showing recorded video');draw(t);requestAnimationFrame(loop);}
$('go').textContent='Click or press Space to start (sound on)';window.demoReady=true;window.seekTo=seek;window.RC=RC;window.shown=()=>rcShown;window.wantFrame=t=>rcFrame(t);const q0=new URLSearchParams(location.search).get("t");tBase=+(q0||0);if(q0!==null)$('go').style.display='none';loop();
