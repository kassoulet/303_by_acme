// main.js - plays a video of frames recorded from the original 303.EXE under emulation (assets/video.webm, on the MODULE timeline) over GARLIC.PAK (PTM) via libopenmpt.
const $=id=>document.getElementById(id),cvs=$('c'),ctx=cvs.getContext('2d');
const OFF=+(new URLSearchParams(location.search).get('off')||0);   // picture-vs-music offset in s (sync is calibrated by eye, see README)
const dur=244.87,v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';v.src=URL.createObjectURL(await (await fetch('assets/video.webm')).blob());   // blob: seeking works even on servers without Range (python http.server)
const draw=sec=>{const t=Math.max(0,Math.min(dur,sec+OFF));if(playing){if(v.paused)v.play().catch(()=>{});if(Math.abs(v.currentTime-t)>0.2)v.currentTime=t;}
  else{if(!v.paused)v.pause();if(Math.abs(v.currentTime-t)>0.01)v.currentTime=t;}
  if(v.readyState>=2)ctx.drawImage(v,0,0,320,200);};
let playing=false,tBase=0,wall0=0,cp=null,ac=null,buf=null,ended=false,seekAt=-1,started=false,muted=false;
const now=()=>performance.now()/1000,cur=()=>playing?Math.min(dur,tBase+(now()-wall0)):tBase;
const fmt=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
async function initAudio(){
  const {ChiptuneJsPlayer}=await import('./vendor/chiptune3.js');
  ac=new AudioContext();cp=new ChiptuneJsPlayer({context:ac,repeatCount:0,interpolationFilter:8});
  cp.gain.connect(ac.destination);await new Promise(r=>cp.onInitialized(r));
  buf=await (await fetch('assets/music.ptm')).arrayBuffer();
  cp.onProgress(m=>{if(!playing||now()-seekAt<0.15)return;const p=m.pos-((ac.outputLatency||0)+(ac.baseLatency||0));if(Math.abs(p-cur())>0.05){tBase=Math.max(0,p);wall0=now();}});
  cp.onEnded(()=>{playing=false;ended=true;tBase=dur;sync();});cp.play(buf);
}
function sync(){$('pp').textContent=playing?'Pause':'Play';}
async function play(){
  if(!started){started=true;$('go').remove();await initAudio().catch(e=>console.error(e));tBase=0;}
  else if(cp&&ended){ended=false;tBase=0;cp.play(buf);}else if(cp)cp.unpause();
  if(tBase>=dur-0.05)seek(0);playing=true;wall0=now();ac&&ac.resume();sync();
}
function pause(){if(!playing)return;tBase=cur();playing=false;cp&&cp.pause();sync();}
function seek(t){t=Math.max(0,Math.min(dur-0.01,t));tBase=t;wall0=now();seekAt=now();cp&&cp.setPos(t);draw(t);}
const toggle=()=>playing?pause():play();
$('pp').onclick=toggle;$('go').onclick=()=>play();$('b10').onclick=()=>seek(cur()-10);$('f10').onclick=()=>seek(cur()+10);
$('fs').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen();
const sk=$('seek');let drag=false;sk.oninput=()=>seek(sk.value/10);sk.onpointerdown=()=>{drag=true;};addEventListener('pointerup',()=>{drag=false;});
cvs.ondblclick=()=>$('fs').click();
addEventListener('keydown',e=>{const k=e.key,big=e.shiftKey?10:5;
  if(e.target===sk&&(k==='ArrowLeft'||k==='ArrowRight'))e.preventDefault();
  if(k===' '){e.preventDefault();toggle();}else if(k==='ArrowLeft')seek(cur()-big);else if(k==='ArrowRight')seek(cur()+big);
  else if(k==='Home')seek(0);else if(k==='End')seek(dur-1);else if(k==='f'||k==='F')$('fs').click();
  else if(k==='m'||k==='M'){muted=!muted;cp&&cp.setVol(muted?0:1);}});
function loop(){const t=cur();if(!drag)sk.value=Math.round(t*10);$('tm').textContent=fmt(t)+' / '+fmt(dur);draw(t);requestAnimationFrame(loop);}
$('go').textContent='Click or press Space to start (sound on)';window.demoReady=true;window.seekTo=seek;const q0=new URLSearchParams(location.search).get("t");tBase=+(q0||0);if(q0!==null)$('go').style.display='none';loop();
