let context,master,noise,ambient
let enabled=true

export function awaken(){
  if(!enabled||!window.AudioContext) return
  if(!context){
    context=new AudioContext()
    master=context.createGain()
    master.gain.value=.48
    master.connect(context.destination)
    noise=context.createBuffer(1,context.sampleRate*3,context.sampleRate)
    const channel=noise.getChannelData(0)
    for(let i=0;i<channel.length;i++) channel[i]=Math.random()*2-1
    ambient=context.createBufferSource()
    ambient.buffer=noise;ambient.loop=true
    const wind=context.createBiquadFilter()
    wind.type='lowpass';wind.frequency.value=230
    const mix=context.createGain();mix.gain.value=.35
    ambient.connect(wind).connect(mix).connect(master)
    ambient.start()
  }
  if(context.state!=='running') context.resume()
}

export function mute(value){
  enabled=!value
  if(enabled) awaken()
  if(master) master.gain.setTargetAtTime(enabled?.48:0,context.currentTime,.02)
}

function voice(hz,end,duration,amount,delay=0,air=false){
  const t=context.currentTime+delay
  const amp=context.createGain()
  let source,pitch
  if(air){
    source=context.createBufferSource();source.buffer=noise
    const filter=context.createBiquadFilter()
    filter.type='bandpass';filter.Q.value=1.4
    source.connect(filter).connect(amp);pitch=filter.frequency
  }else{
    source=context.createOscillator();source.connect(amp);pitch=source.frequency
  }
  pitch.setValueAtTime(hz,t);pitch.exponentialRampToValueAtTime(end,t+duration)
  amp.gain.setValueAtTime(0,t);amp.gain.linearRampToValueAtTime(amount,t+.015)
  amp.gain.exponentialRampToValueAtTime(.0001,t+duration)
  amp.connect(master);source.start(t);source.stop(t+duration)
}

export function fx(kind){
  if(!enabled || !context) return
  if(kind==='equip'){
    voice(330,330,.58,.19);voice(495,495,.7,.12,.075)
  }else if(kind==='step'||kind==='armorStep'){
    const iron=kind==='armorStep'
    const pitch=1+Math.random()*.14
    voice((iron?104:138)*pitch,48,.19,.25)
    voice(480*pitch,145,.16,.48,0,true)
    voice(3400*pitch,1700,.16,iron?.18:.065,.042,true)
    if(iron) voice(1130*pitch,920,.14,.03,.061)
  }else if(kind==='hit'||kind==='hurt'){
    voice(154,44,.42,.95);voice(3500,600,.32,1.55,0,true)
    for(const pitch of [591,1190,1793,2647]) voice(pitch,pitch*.93,.68,.12)
  }else if(kind==='wind'){
    voice(92,62,1,.47);voice(220,1400,1.08,.87,0,true)
  }else if(['swing','slash','roll','heavy'].includes(kind)){
    voice(1650,155,.45,1.48,kind==='heavy'?.38:kind==='slash'?.11:0,true)
  }else if(['heal','restored','victory','start','defeat'].includes(kind)){
    const notes=kind==='defeat'?[146,110,73,55]:kind==='heal'||kind==='restored'?[440,660]:[110,164.81,220,261.63,329.63]
    notes.forEach((n,i)=>{voice(n,n*.997,2,.23,.16*i);voice(n*2,n*2,1.2,.07,.16*i)})
  }
}
export function sleepAudio(){context?.suspend()}
