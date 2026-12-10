/* ═════════════════════════════════════════════════════════════════
   Blank — sound
   ─────────────────────────────────────────────────────────────────
   Synthesized with the Web Audio API. No audio files. No library.

     open    — a breath. Returning to today from earlier pages.
     page    — a paper turn. Any view transition.
     close   — a thud. "Done for today."
     key     — a typebar strike. One letter, slightly uneven each time.
     space   — a heavier bar thump.
     back    — a softer reverse click for corrections.
     return  — bell + carriage zip. Enter sends the capsule home.

   Off by default. Opt-in. Key strikes are throttled so fast typing
   never stacks into a rattle.
   ═════════════════════════════════════════════════════════════════ */

window.Sound = (function () {
  "use strict";
  const KEY = "blank_sound";
  let ctx = null, master = null, enabled = false, lastKeyAt = 0, voice = "classic";
  const VOICES = {
    classic: {freq:2500, gainVal:.13, dur:.045, thump:210, thumpGain:.045},
    soft:    {freq:1750, gainVal:.07, dur:.05,  thump:165, thumpGain:.028},
    wooden:  {freq:950,  gainVal:.15, dur:.07,  thump:125, thumpGain:.085}
  };
  function setVoice(v){ if(VOICES[v]){ voice=v; try{localStorage.setItem("blank_sound_voice",v);}catch{} } return voice; }
  function readPreference(){ try{return localStorage.getItem(KEY)==="on";}catch{return false;} }
  function savePreference(value){ try{localStorage.setItem(KEY,value?"on":"off");}catch{} }
  function isEnabled(){return enabled;}
  function ensureContext(){
    if(!ctx){ const AC=window.AudioContext||window.webkitAudioContext; if(!AC)return null; ctx=new AC(); master=ctx.createGain(); master.gain.value=0.9; master.connect(ctx.destination); }
    if(ctx.state==="suspended")ctx.resume().catch(()=>{}); return ctx;
  }
  function noiseBuffer(c,duration){ const length=Math.floor(c.sampleRate*duration), buffer=c.createBuffer(1,length,c.sampleRate), data=buffer.getChannelData(0); for(let i=0;i<length;i++)data[i]=Math.random()*2-1; return buffer; }
  function breath(c,t0,dest){ const DUR=.5,src=c.createBufferSource(); src.buffer=noiseBuffer(c,DUR); const filter=c.createBiquadFilter(); filter.type="lowpass"; filter.Q.value=.7; filter.frequency.setValueAtTime(200,t0); filter.frequency.linearRampToValueAtTime(900,t0+DUR*.4); filter.frequency.linearRampToValueAtTime(300,t0+DUR); const gain=c.createGain(); gain.gain.setValueAtTime(0,t0); gain.gain.linearRampToValueAtTime(.05,t0+DUR*.35); gain.gain.linearRampToValueAtTime(0,t0+DUR); src.connect(filter).connect(gain).connect(dest); src.start(t0); src.stop(t0+DUR+.05); }
  function page(c,t0,dest){ const DUR=.22,src=c.createBufferSource(); src.buffer=noiseBuffer(c,DUR); const filter=c.createBiquadFilter(); filter.type="bandpass"; filter.Q.value=1.2; filter.frequency.setValueAtTime(1200,t0); filter.frequency.linearRampToValueAtTime(2800,t0+DUR*.7); const gain=c.createGain(); gain.gain.setValueAtTime(0,t0); gain.gain.linearRampToValueAtTime(.04,t0+.03); gain.gain.linearRampToValueAtTime(.018,t0+DUR*.6); gain.gain.linearRampToValueAtTime(0,t0+DUR); src.connect(filter).connect(gain).connect(dest); src.start(t0); src.stop(t0+DUR+.05); }
  function thud(c,t0,dest){ const DUR=.3,osc=c.createOscillator(); osc.type="sine"; osc.frequency.setValueAtTime(110,t0); osc.frequency.exponentialRampToValueAtTime(60,t0+DUR); const oscGain=c.createGain(); oscGain.gain.setValueAtTime(0,t0); oscGain.gain.linearRampToValueAtTime(.09,t0+.008); oscGain.gain.exponentialRampToValueAtTime(.001,t0+DUR); osc.connect(oscGain).connect(dest); osc.start(t0); osc.stop(t0+DUR); const click=c.createBufferSource(); click.buffer=noiseBuffer(c,.02); const clickFilter=c.createBiquadFilter(); clickFilter.type="bandpass"; clickFilter.frequency.value=1800; clickFilter.Q.value=2; const clickGain=c.createGain(); clickGain.gain.setValueAtTime(.03,t0); clickGain.gain.exponentialRampToValueAtTime(.001,t0+.03); click.connect(clickFilter).connect(clickGain).connect(dest); click.start(t0); click.stop(t0+.04); }
  /* One typebar hitting the ribbon: a bright tick, then a woody knock.
     Pitch drifts a few percent per strike — no two letters sound alike. */
  function strike(c,t0,dest,opts){
    const {freq=2400, gainVal=.14, dur=.05, thump=180, thumpGain=.05} = opts||{};
    const drift = 0.94 + Math.random()*0.12;
    const src=c.createBufferSource(); src.buffer=noiseBuffer(c,dur);
    const f=c.createBiquadFilter(); f.type="bandpass"; f.Q.value=1.1; f.frequency.value=freq*drift;
    const g=c.createGain(); g.gain.setValueAtTime(gainVal,t0); g.gain.exponentialRampToValueAtTime(.001,t0+dur);
    src.connect(f).connect(g).connect(dest); src.start(t0); src.stop(t0+dur+.02);
    const osc=c.createOscillator(); osc.type="triangle"; osc.frequency.setValueAtTime(thump*drift,t0); osc.frequency.exponentialRampToValueAtTime(thump*.55*drift,t0+.045);
    const og=c.createGain(); og.gain.setValueAtTime(thumpGain,t0); og.gain.exponentialRampToValueAtTime(.001,t0+.05);
    osc.connect(og).connect(dest); osc.start(t0); osc.stop(t0+.06);
  }
  function bell(c,t0,dest){
    const osc=c.createOscillator(); osc.type="sine"; osc.frequency.value=2093;
    const g=c.createGain(); g.gain.setValueAtTime(.045,t0); g.gain.exponentialRampToValueAtTime(.0008,t0+.5);
    osc.connect(g).connect(dest); osc.start(t0); osc.stop(t0+.55);
    const harm=c.createOscillator(); harm.type="sine"; harm.frequency.value=3136;
    const hg=c.createGain(); hg.gain.setValueAtTime(.018,t0); hg.gain.exponentialRampToValueAtTime(.0008,t0+.28);
    harm.connect(hg).connect(dest); harm.start(t0); harm.stop(t0+.3);
  }
  function carriageZip(c,t0,dest){
    const DUR=.3,src=c.createBufferSource(); src.buffer=noiseBuffer(c,DUR);
    const f=c.createBiquadFilter(); f.type="bandpass"; f.Q.value=2.4;
    f.frequency.setValueAtTime(900,t0); f.frequency.exponentialRampToValueAtTime(3200,t0+DUR*.65); f.frequency.exponentialRampToValueAtTime(1500,t0+DUR);
    const g=c.createGain(); g.gain.setValueAtTime(0,t0); g.gain.linearRampToValueAtTime(.055,t0+.02); g.gain.linearRampToValueAtTime(0,t0+DUR);
    src.connect(f).connect(g).connect(dest); src.start(t0); src.stop(t0+DUR+.03);
  }
  function play(kind){
    if(!enabled)return; const c=ensureContext(); if(!c)return;
    const now=performance.now();
    if((kind==="key"||kind==="space"||kind==="back") && now-lastKeyAt<28) return; /* fast typing merges */
    lastKeyAt=now;
    const t0=c.currentTime+.01;
    try{
      if(kind==="open")breath(c,t0,master);
      else if(kind==="page")page(c,t0,master);
      else if(kind==="close")thud(c,t0,master);
      else if(kind==="key")strike(c,t0,master,VOICES[voice]||VOICES.classic);
      else if(kind==="space")strike(c,t0,master,{freq:1100,gainVal:.12,dur:.06,thump:150,thumpGain:.07});
      else if(kind==="back")strike(c,t0,master,{freq:1700,gainVal:.08,dur:.04,thump:260,thumpGain:.03});
      else if(kind==="return"){ bell(c,t0,master); carriageZip(c,t0+.02,master); }
    }catch{}
  }
  function setEnabled(value){ enabled=!!value; savePreference(enabled); if(enabled)ensureContext(); return enabled; }
  function toggle(){return setEnabled(!enabled);}
  function boot(){ enabled=readPreference(); try{const v=localStorage.getItem("blank_sound_voice"); if(v&&VOICES[v])voice=v;}catch{} if(enabled)document.addEventListener("pointerdown",()=>ensureContext(),{once:true,passive:true}); }
  return {boot,isEnabled,setEnabled,toggle,play,setVoice,getVoice:()=>voice};
})();
