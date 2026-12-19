import {Duel} from './combat.js'
import {newRun,restore,stats,victory,claim,gifts} from './run.js'
import {createWorld} from './world.js'
import {loadAssets} from './assets.js'
import {awaken,fx,mute,sleepAudio} from './audio.js'

const $=s=>document.querySelector(s)
const canvas=$('#world'), dialog=$('dialog'), title=$('#title'), stick=$('#stick')
let run=newRun(),best=0,quiet=false
try{
  const saved=restore(localStorage.getItem('camelot-run'),Number(localStorage.getItem('camelot-stage')))
  run=saved.run
  best=saved.best
  quiet=localStorage.getItem('camelot-mute')==='1'
}catch{}
function save(){
  try{
    localStorage.setItem('camelot-run',JSON.stringify({run,best}))
    localStorage.setItem('camelot-mute',quiet?'1':'0')
  }catch{}
}

let mode='menu',duel=new Duel(),world,elapsed=0,previous=0,started=0,notice=0,finish=0
const held=new Set()
const touch={x:0,y:0,id:null}
const reduce=matchMedia('(prefers-reduced-motion: reduce)')

function clearInput(){
  held.clear()
  duel.buffer=null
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
  $('#begin').textContent=run.defeated?'Continue run':'Begin run'
  $('#record').textContent=best?`Best: ${tally(best)}`:'How long can you stand?'
  $('#begin').disabled=false
  duel=new Duel()
}

function flash(text){
  $('#tip').textContent=text;notice=elapsed+1.14
}

function tally(count=run.defeated){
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
      run=victory(run,duel)
      best=Math.max(best,run.defeated)
      $('#defeated').textContent=tally()
    }else run=newRun()
    save()
  }
}

function start(){
  if(run.offers.length) return shrine()
  awaken();fx('start');clearInput()
  document.activeElement?.blur()
  mode='fight'
  document.body.classList.remove('menu')
  title.hidden=true
  $('#hud').hidden=$('#pause').hidden=false
  duel=new Duel(run,onEvent)
  $('#location').textContent=duel.boss.place
  $('#name').textContent=duel.boss.name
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
  dialog.classList.remove('shrine')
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
  const relics=Object.entries(run.levels).map(([key,n])=>`${gifts[key].name} × ${n}`).join(' · ')
  modal('Paused',`<p>${duel.boss.place} · Duel ${duel.wave}</p><p>${tally()} · Best: ${best}</p>${relics?`<p>${relics}</p>`:''}`,[
    ['Resume',()=>{document.activeElement?.blur();awaken()}],['How to play',guide],['Title screen',menu],
  ])
}
function shrine(){
  const details=`<p class="tally">${tally()}</p>
    <p class="supplies">${run.hp} / ${stats(run).hp} HP &nbsp; · &nbsp; ${run.flasks} ${run.flasks===1?'flask':'flasks'}</p>`
  modal('Choose a blessing',details,[['Save & return',menu]])
  dialog.classList.add('shrine')
  $('#options button').className='text'
  const giftsRow=document.createElement('div')
  giftsRow.className='gifts'
  for(const key of run.offers){
    const gift=gifts[key]
    const button=document.createElement('button')
    button.innerHTML=`<svg aria-hidden="true"><use href="#${gift.icon}"/></svg><span>${gift.name}<small>${gift.text}</small></span>`
    button.onclick=()=>{
      run=claim(run,key)
      save();dialog.close();start()
    }
    giftsRow.append(button)
  }
  $('#options').prepend(giftsRow)
  giftsRow.firstElementChild.focus({preventScroll:true})
}
function end(){
  finish=0
  if(duel.result==='victory') return shrine()
  modal('The king falls',`<p class="tally">${tally(duel.wave-1)}</p><p>Best: ${best}</p><p>Slain by ${duel.boss.name}.</p>`,[['New run',start],['Title screen',menu]])
}
dialog.addEventListener('cancel',event=>{
  event.preventDefault()
  if(dialog.classList.contains('shrine')) $('#options .text').click()
  else if(!duel.result) $('#options button').click()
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
  else if(action==='heal' && duel.player.hp===duel.player.max) flash('Health is full')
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

const health=$('#health'),stamina=$('#stamina'),blood=$('#blood'),locationName=$('#location'),tip=$('#tip')
const flasks=document.querySelectorAll('#hud b')
const shown={}
function hud(){
  const hp=duel.player.hp/duel.player.max,enemy=duel.enemy.hp/duel.enemy.max
  if(shown.hp!==hp){
    shown.hp=hp
    health.style.transform=`scaleX(${hp})`
  }
  if(shown.stamina!==duel.stamina){
    shown.stamina=duel.stamina
    stamina.style.transform=`scaleX(${duel.stamina/100})`
  }
  if(shown.enemy!==enemy){
    shown.enemy=enemy
    blood.style.transform=`scaleX(${enemy})`
  }
  const intro=elapsed-started<=2.1
  if(shown.intro!==intro){
    shown.intro=intro
    locationName.style.opacity=intro?'1':'0'
  }
  if(elapsed>notice && tip.textContent) tip.textContent=''
  if(shown.flasks!==duel.flasks){
    shown.flasks=duel.flasks
    for(const label of flasks) label.textContent=duel.flasks
  }
}
let pendingFrame=0
function resumeFrames(){
  if(!pendingFrame&&world&&!dialog.open&&!document.hidden){
    previous=performance.now()
    pendingFrame=requestAnimationFrame(frame)
  }
}
dialog.addEventListener('close',resumeFrames)
document.addEventListener('visibilitychange',resumeFrames)
function frame(now){
  pendingFrame=0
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
  if(!dialog.open&&!document.hidden) pendingFrame=requestAnimationFrame(frame)
}
async function boot(){
  document.body.classList.add('menu')
  const assets=await loadAssets(ratio=>$('#begin').textContent=`Loading ${Math.floor(ratio*100)}%`)
  world=createWorld(canvas,assets)
  menu()
  frame(performance.now())
  await world.prepareCombat()
}
boot().catch(error=>{
  console.error(error)
  $('#begin').hidden=true
  $('#failure').hidden=false
  $('#failure').textContent='The courtyard could not load. Refresh your connection or try a browser with WebGL 2.'
})
