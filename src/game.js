import {Duel} from './combat.js'
import {newRun,restore,stats,victory,claim,gifts,heirlooms} from './run.js'
import {createWorld} from './world.js'
import {loadAssets} from './assets.js'
import {awaken,fx,mute,sleepAudio} from './audio.js'
import {friendDuels} from './friends.js'

const $=s=>document.querySelector(s)
const canvas=$('#world'), dialog=$('dialog'), title=$('#title'), stick=$('#stick')
let run=newRun(),best=0,kills=0,equipped=null,quiet=false
try{
  const saved=restore(localStorage.getItem('camelot-run'),Number(localStorage.getItem('camelot-stage')))
  run=saved.run
  best=saved.best
  kills=saved.kills
  equipped=saved.equipped
  quiet=localStorage.getItem('camelot-mute')==='1'
}catch{}
function save(){
  try{
    localStorage.setItem('camelot-run',JSON.stringify({run,best,kills,equipped}))
    localStorage.setItem('camelot-mute',quiet?'1':'0')
  }catch{}
}

let mode='menu',duel=new Duel(),world,elapsed=0,previous=0,started=0,notice=0,finish=0
const held=new Set()
const touch={x:0,y:0,id:null}
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
const friends=friendDuels({modal,menu,enter,clearInput,onEvent})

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
  document.body.classList.remove('online')
  document.body.classList.add('menu')
  $('#hud').hidden=$('#pause').hidden=true
  title.hidden=false
  $('#begin').textContent=run.defeated?'Continue run':'Begin run'
  $('#record').textContent=best?`Best: ${tally(best)}`:'How long can you stand?'
  $('#heirlooms').disabled=false
  $('#heirlooms').textContent=equipped?`Heirlooms · ${heirlooms[equipped].name}`:'Heirlooms'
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
      kills++
      equipped??='pendant'
      best=Math.max(best,run.defeated)
      $('#defeated').textContent=tally()
    }else run=newRun(0,equipped)
    save()
  }
}

function start(){
  if(run.offers.length) return shrine()
  awaken();fx('start')
  enter(new Duel(run,onEvent),tally())
}

function enter(next,label){
  clearInput()
  document.activeElement?.blur()
  mode='fight'
  document.body.classList.remove('menu')
  document.body.classList.toggle('online',Boolean(next.online))
  title.hidden=true
  $('#hud').hidden=$('#pause').hidden=false
  duel=next
  $('#pause').setAttribute('aria-label',duel.online?'Leave duel':'Pause')
  $('#pause use').setAttribute('href',duel.online?'#close':'#bars')
  $('#location').textContent=duel.online?'3':duel.boss.place
  $('#name').textContent=duel.online?'Your friend':duel.boss.name
  $('#defeated').textContent=label
  notice=0;started=elapsed;finish=0
  $('#tip').textContent=''
  hud()
}

function modal(heading,content,choices,keepOpen=false){
  clearInput()
  $('#heading').textContent=heading
  $('#detail').innerHTML=content
  $('#options').replaceChildren()
  dialog.classList.remove('shrine','vault')
  for(const [label,fn] of choices){
    const button=document.createElement('button')
    button.textContent=label
    button.className=$('#options').childElementCount?'text':'primary'
    button.onclick=()=>{if(!keepOpen) dialog.close();fn()}
    $('#options').append(button)
  }
  dialog.showModal();dialog.scrollTop=0
}
function guide(){
  modal('How to play',$('#instructions').innerHTML,[['Return',()=>{if(mode==='fight') pause()}]])
}
function collection(returnTo){
  const active=run.defeated>0
  const details=`<p class="tally">${tally(kills)} in total</p>
    <p class="supplies">${active?'Your current run keeps its gear. ':''}Choose one heirloom for your next run. It stays yours after death.</p>`
  modal('Heirlooms',details,[['Return',returnTo]])
  dialog.classList.add('shrine','vault')
  const back=$('#options button')
  back.className='text'
  const list=document.createElement('div')
  list.className='gifts'
  for(const [key,item] of Object.entries(heirlooms)){
    const button=document.createElement('button')
    button.disabled=kills<item.kills
    button.innerHTML=`<svg aria-hidden="true"><use href="#${item.icon}"/></svg><span>${item.name}<small>${item.text}</small></span><em></em>`
    button.dataset.key=key
    button.onclick=()=>{
      equipped=key
      if(!active) run=newRun(0,key)
      save();update();button.focus({preventScroll:true});awaken();fx('equip')
    }
    list.append(button)
  }
  function update(){
    for(const button of list.children){
      const key=button.dataset.key,chosen=equipped===key
      const needed=heirlooms[key].kills-kills
      button.setAttribute('aria-pressed',chosen)
      button.querySelector('em').textContent=chosen?'Equipped':needed>0?`${needed} more ${needed===1?'kill':'kills'}`:'Equip'
    }
  }
  update()
  $('#options').prepend(list)
  list.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
}
function pause(){
  if(mode!=='fight'||dialog.open||duel.result) return
  if(duel.online) return friends.leave()
  const relics=[heirlooms[run.heirloom]?.name,...Object.entries(run.levels).map(([key,n])=>`${gifts[key].name} × ${n}`)].filter(Boolean).join(' · ')
  modal('Paused',`<p>${duel.boss.place} · Duel ${duel.wave}</p><p>${tally()} · Best: ${best}</p>${relics?`<p>${relics}</p>`:''}`,[
    ['Resume',()=>{document.activeElement?.blur();awaken()}],['How to play',guide],['Title screen',menu],
  ])
}
function shrine(){
  const unlocked=Object.values(heirlooms).find(item=>item.kills===kills)
  const details=`<p class="tally">${tally()}</p>
    <p class="supplies">${run.hp} / ${stats(run).hp} HP &nbsp; · &nbsp; ${run.flasks} ${run.flasks===1?'flask':'flasks'}</p>
    ${unlocked?`<p class="unlock">Unlocked for future runs: ${unlocked.name}</p>`:''}`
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
  const next=Object.values(heirlooms).find(item=>item.kills>kills)
  const progress=next?`<p>${kills} / ${next.kills} lifetime kills to unlock ${next.name}</p>`:''
  const gear=equipped?`<p class="unlock">Equipped: ${heirlooms[equipped].name}</p>`:''
  modal('The king falls',`<p class="tally">${tally(duel.wave-1)}</p><p>Best: ${best}</p><p>Slain by ${duel.boss.name}.</p>${progress}${gear}`,[['New run',start],['Heirlooms',()=>collection(end)],['Title screen',menu]])
}
dialog.addEventListener('cancel',event=>{
  event.preventDefault()
  if(friends.active){
    if(duel.online&&!duel.result) dialog.close()
    else friends.leave()
  }else if(dialog.classList.contains('shrine')) $('#options .text').click()
  else if(!duel.result) $('#options button').click()
})
$('#begin').onclick=start
$('#heirlooms').onclick=()=>collection(menu)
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
  else if(duel.online) friends.input(action)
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
function unfocus(){
  clearInput()
  if(duel.online) friends.input()
  else pause()
}
window.addEventListener('blur',unfocus)
window.addEventListener('pagehide',friends.disconnect)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){unfocus();sleepAudio()}
  else if(duel.online) awaken()
})
// Safari can ignore the viewport scale limits. Cancel browser gestures without
// swallowing the individual pointer events used by the stick and attacks.
for(const type of ['gesturestart','gesturechange']){
  document.addEventListener(type,e=>e.preventDefault(),{passive:false})
}
document.addEventListener('touchmove',e=>{
  if(e.touches.length>1 && e.cancelable) e.preventDefault()
},{passive:false})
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
  // A small vertical wobble shouldn't pull a strafing thumb into the enemy.
  touch.x=x/scale;touch.y=Math.abs(y)<Math.abs(x)*.18?0:-y/scale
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
  const intro=duel.online?friends.phase==='countdown':elapsed-started<=2.1
  if(intro&&duel.online){
    const number=String(Math.max(1,Math.ceil(3-(elapsed-started))))
    if(locationName.textContent!==number) locationName.textContent=number
  }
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
      if(duel.online){
        friends.input()
        duel.animate(dt)
      }else{
        const steps=Math.ceil(dt*90)
        for(let i=0;i<steps;i++) duel.update(dt/steps)
      }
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
  friends.init()
  await world.prepareCombat()
}
boot().catch(error=>{
  console.error(error)
  $('#begin').hidden=true
  $('#failure').hidden=false
  $('#failure').textContent='The courtyard could not load. Refresh your connection or try a browser with WebGL 2.'
})
