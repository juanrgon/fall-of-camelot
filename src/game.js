import {Duel,encounters} from './combat.js'
import {createWorld} from './world.js'
import {loadAssets} from './assets.js'
import {awaken,fx,mute,sleepAudio} from './audio.js'

const $=s=>document.querySelector(s)
const canvas=$('#world'), dialog=$('dialog'), title=$('#title'), stick=$('#stick')
let stage=0,quiet=false
try{
  stage=Number(localStorage.getItem('camelot-stage'))||0
  if(!encounters[stage]) stage=0
  quiet=localStorage.getItem('camelot-mute')==='1'
}catch{}
function save(){
  try{
    localStorage.setItem('camelot-stage',stage)
    localStorage.setItem('camelot-mute',quiet?'1':'0')
  }catch{}
}

let mode='menu',duel=new Duel(0),world,elapsed=0,previous=0,started=0,notice=0,finish=0
const held=new Set()
const touch={x:0,y:0,id:null}
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
const lines=[
  'Gareth falls. Beyond the gate, a familiar blade scrapes the stones.',
  'The keep is silent. A sworn brother waits among the ashes.',
  'Gawain yields his last breath. Your son holds the crown.',
  'Mordred is slain. The throne is yours, but the Round Table will stand empty.',
]

function clearInput(){
  held.clear()
  touch.x=touch.y=duel.axis.x=duel.axis.y=0
  touch.id=null
  $('#stick i').style.transform=''
}

function menu(){
  clearInput()
  mode='menu'
  document.body.classList.add('menu')
  $('#hud').hidden=$('#pause').hidden=true
  title.hidden=false
  $('#begin').textContent=stage?'Continue':'Begin journey'
  $('#begin').disabled=false
  duel=new Duel(0)
}

function flash(text){
  $('#tip').textContent=text;notice=elapsed+1.14
}

function tally(){
  const count=duel.stage+(duel.result==='victory'?1:0)
  return `${count} ${count===1?'enemy':'enemies'} defeated`
}

function onEvent(name){
  fx(name)
  if(name==='hit'||name==='hurt'){
    world.impact(name==='hit'?duel.enemy:duel.player,!reduce.matches)
    if(name==='hurt') $('#wound').animate({opacity:[.9,0]},{duration:590})
  }
  if(name==='tired') flash('Exhausted')
  if(name==='wind') flash({thrust:'Thrust',cleave:'Overhead cleave',sweep:'Wide sweep'}[duel.attack.kind])
  if(name==='restored') flash('Health restored')
  if(name==='defeat'||name==='victory'){
    finish=elapsed+1.23
    clearInput()
    if(name==='victory'){
      $('#defeated').textContent=tally()
      stage=(duel.stage+1)%encounters.length
      save()
    }
  }
}

function start(){
  awaken();fx('start');clearInput()
  document.activeElement?.blur()
  mode='fight'
  document.body.classList.remove('menu')
  title.hidden=true
  $('#hud').hidden=$('#pause').hidden=false
  $('#location').textContent=encounters[stage].place
  $('#name').textContent=encounters[stage].name
  duel=new Duel(stage,onEvent)
  $('#defeated').textContent=tally()
  notice=0;started=elapsed;finish=0
  $('#tip').textContent=''
  hud()
}

function modal(heading,content,choices){
  clearInput()
  $('#heading').textContent=heading
  $('#detail').innerHTML=content
  $('#options').replaceChildren()
  for(const [label,fn] of choices){
    const button=document.createElement('button')
    button.textContent=label
    button.className=$('#options').childElementCount?'text':'primary'
    button.onclick=()=>{dialog.close();fn()}
    $('#options').append(button)
  }
  dialog.showModal();dialog.scrollTop=0
}
function guide(){
  modal('How to play',$('#instructions').innerHTML,[['Return',()=>{if(mode==='fight') pause()}]])
}
function pause(){
  if(mode!=='fight'||dialog.open||duel.result) return
  modal('Paused',`<p>${duel.boss.place} · Duel ${duel.stage+1} of 4</p>`,[
    ['Resume',()=>{document.activeElement?.blur();awaken()}],['How to play',guide],['Title screen',menu],
  ])
}
function end(){
  finish=0
  const score=`<p class="tally">${tally()}</p>`
  if(duel.result==='defeat'){
    modal('The king falls',`${score}<p>${duel.boss.name} still guards the way.</p><p>Wait for the last instant to roll. A missed blow leaves the knight exposed.</p>`,[['Try again',start],['Title screen',menu]])
  }else{
    const final=duel.stage===encounters.length-1
    modal(final?'The last king':'Oath fulfilled',`${score}<p>${lines[duel.stage]}</p>`,[[final?'Play again':'Press on',start],['Title screen',menu]])
  }
}
dialog.addEventListener('cancel',event=>{
  event.preventDefault()
  if(!duel.result) $('#options button').click()
})
$('#begin').onclick=start
$('#guide').onclick=guide
$('#pause').onclick=pause
function soundIcon(){
  $('#sound').setAttribute('aria-pressed',!quiet)
  $('#sound use').setAttribute('href',quiet?'#silent':'#audio')
}
if(quiet) mute(true)
soundIcon()
$('#sound').onclick=()=>{quiet=!quiet;mute(quiet);soundIcon();save()}

function move(){
  const key=(a,b)=>Number(held.has(a)||held.has(b))
  duel.axis.x=touch.x+key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')
  duel.axis.y=touch.y+key('KeyW','ArrowUp')-key('KeyS','ArrowDown')
}
function act(action){
  if(mode!=='fight'||dialog.open||duel.result) return
  move()
  if(action==='heal' && !duel.flasks) flash('No draughts left')
  else if(action==='heal' && duel.player.hp===100) flash('Health is full')
  else duel.act(action)
}
const actions={KeyJ:'slash',KeyK:'heavy',KeyF:'heal',Space:'roll'}
window.addEventListener('keydown',e=>{
  if(dialog.open||e.metaKey||e.ctrlKey||e.altKey) return
  if(mode!=='fight') return
  if(e.code==='Escape') return pause()
  if(e.code==='Space' || e.code.startsWith('Arrow')) e.preventDefault()
  held.add(e.code)
  if(!e.repeat&&actions[e.code]) act(actions[e.code])
})
window.addEventListener('keyup',e=>held.delete(e.code))
window.addEventListener('blur',()=>{clearInput();pause()})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){pause();sleepAudio()}
  else previous=performance.now()
})
canvas.addEventListener('contextmenu',e=>e.preventDefault())
canvas.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse') act(e.button===2?'heavy':'slash')
})
for(const button of document.querySelectorAll('[data-action]')){
  button.onpointerdown=e=>{e.preventDefault();act(button.dataset.action)}
  button.onclick=e=>{if(!e.detail) act(button.dataset.action)}
}
function stickInput(e){
  if(touch.id!==e.pointerId) return
  const rect=stick.getBoundingClientRect()
  const x=e.clientX-rect.left-rect.width/2,y=e.clientY-rect.top-rect.height/2
  const radius=rect.width*.31,scale=Math.max(Math.hypot(x,y),radius)
  touch.x=x/scale;touch.y=-y/scale
  $('#stick i').style.transform=`translate(${touch.x*radius}px,${-touch.y*radius}px)`
}
stick.onpointerdown=e=>{
  if(touch.id!==null) return
  touch.id=e.pointerId;stick.setPointerCapture(e.pointerId);stickInput(e)
}
stick.onpointermove=stickInput
stick.onlostpointercapture=e=>{if(e.pointerId===touch.id) clearInput()}

function hud(){
  $('#health').style.transform=`scaleX(${duel.player.hp/100})`
  $('#stamina').style.transform=`scaleX(${duel.stamina/100})`
  $('#blood').style.transform=`scaleX(${duel.enemy.hp/duel.enemy.max})`
  $('#location').style.opacity=elapsed-started>2.1?'0':'1'
  if(elapsed>notice && $('#tip').textContent) $('#tip').textContent=''
  for(const b of document.querySelectorAll('#hud b')) if(b.textContent!==String(duel.flasks)) b.textContent=duel.flasks
}
function frame(now){
  const dt=Math.min(.08,(now-previous)/1000)
  previous=now
  if(!dialog.open && !document.hidden){
    elapsed+=dt
    if(mode==='fight'){
      move()
      const steps=Math.ceil(dt*90)
      for(let i=0;i<steps;i++) duel.update(dt/steps)
      hud()
      if(finish && elapsed>=finish) end()
    }
    world.render(duel,reduce.matches&&mode==='menu'?0:elapsed,dt,mode==='menu')
  }
  requestAnimationFrame(frame)
}
async function boot(){
  document.body.classList.add('menu')
  const assets=await loadAssets(ratio=>$('#begin').textContent=`Loading ${Math.floor(ratio*100)}%`)
  world=createWorld(canvas,assets)
  menu()
  frame(performance.now())
}
boot().catch(error=>{
  console.error(error)
  $('#begin').hidden=true
  $('#failure').hidden=false
  $('#failure').textContent='The courtyard could not load. Refresh your connection or try a browser with WebGL 2.'
})
