import {Duel} from './combat.js'
import {awaken,fx} from './audio.js'

const endpoint=import.meta.env.VITE_DUEL_URL || (import.meta.env.DEV
  ? 'ws://127.0.0.1:49111'
  : 'wss://fall-of-camelot-duels.fall-of-camelot.workers.dev')
const errors={
  full:'Both places in this duel are taken.',
  expired:'This invitation has expired. Ask your friend for a new link.',
  left:'Your friend left the duel.',
  lost:'The connection was lost. Create a new invite to play again.',
}
const $=s=>document.querySelector(s)
const dialog=$('dialog')
const inputValue=x=>Math.round(Math.min(1,Math.max(-1,x))*100)/100

// The server decides hits, stamina, and results. Blend the last two poses at
// display rate so a 30 Hz snapshot stream doesn't cap the rendering frame rate.
class OnlineDuel extends Duel {
  constructor(seat,emit){
    super(undefined,emit)
    this.online=true
    this.seat=seat
    this.player.z=seat?-3.2:3.2
    this.enemy.z=-this.player.z
    this.player.yaw=seat?0:Math.PI
    this.enemy.yaw=seat?Math.PI:0
    this.enemy.hp=this.enemy.max=100
    this.flasks=1
    this.age=0
  }

  receive(message){
    this.previous=this.latest||message.players
    this.latest=message.players
    this.age=0
    const me=this.latest[this.seat]
    this.stamina=me.stamina;this.flasks=me.flasks
    for(const [index,event] of message.events){
      if(index===this.seat) this.emit(event)
      else if(event==='hit') this.emit('hurt')
      else if(event==='slash'||event==='heavy') fx(event)
      else if(event==='roll') fx('roll')
      else if(event==='heal') fx('heal')
    }
  }

  animate(dt){
    if(!this.latest) return
    this.age+=dt
    const mix=Math.min(1,this.age*30)
    for(let i=0;i<2;i++){
      const actor=i===this.seat?this.player:this.enemy
      const from=this.previous[i],to=this.latest[i]
      Object.assign(actor,to)
      actor.x=from.x+(to.x-from.x)*mix
      actor.z=from.z+(to.z-from.z)*mix
      actor.walk=from.walk+(to.walk-from.walk)*mix
      actor.time+=this.result?this.age:Math.min(.033,this.age)
      actor.flash=Math.max(0,actor.flash-this.age)
      if(this.result && actor.hp>0 && this.age>.45) actor.action='idle'
    }
  }
}

export function friendDuels({modal,menu,enter,clearInput,onEvent}){
  let socket,seat,phase,game,heartbeat,timeout,finish,lastInput,lastReply
  let score=[0,0]
  function send(data){
    if(socket?.readyState===WebSocket.OPEN) socket.send(JSON.stringify(data))
  }
  function cleanup(){
    clearInterval(heartbeat);clearTimeout(timeout);clearTimeout(finish)
    send({type:'leave'})
    socket?.close();socket=null;phase=null;game=null
    if(dialog.open) dialog.close()
    if(location.hash.startsWith('#duel=')) history.replaceState(null,'',location.pathname+location.search)
    menu()
  }
  function fail(reason){
    cleanup()
    modal('Duel ended',`<p>${errors[reason]||errors.lost}</p>`,[['New invitation',()=>connect()],['Return',menu]])
  }
  function room(heading,body,choices){
    if(dialog.open) dialog.close()
    modal(heading,body,choices,true)
  }
  function invite(id){
    phase='invite'
    const url=new URL(location.href);url.hash=`duel=${id}`
    const controls=[['Copy link',async()=>{
      const input=$('#invite')
      try{
        await navigator.clipboard.writeText(url.href)
        if(phase==='invite') $('#roomStatus').textContent='Link copied. Waiting for your friend…'
      }catch{
        if(phase==='invite'){
          input.focus();input.select()
          $('#roomStatus').textContent='Copy the selected link and send it to your friend.'
        }
      }
    }]]
    if(navigator.share) controls.push(['Share link',async()=>{
      try{await navigator.share({title:'Duel me in Fall of Camelot',url:url.href})}catch{ /* Share sheet dismissed. */ }
    }])
    controls.push(['Cancel',cleanup])
    room('Duel a friend',`<p>Send this private link to one friend. Keep this screen open until they join.</p>
      <input id="invite" class="invite" aria-label="Invitation link" readonly>
      <p class="room-state" id="roomStatus" role="status">Waiting for your friend…</p>`,controls)
    $('#invite').value=url.href
    $('#invite').onclick=e=>e.target.select()
  }
  function lobby(result){
    phase='lobby'
    const summary=result?`<p class="tally">You ${score[seat]} : ${score[1-seat]} Friend</p>`:
      '<p>You each get a sword, 100 health and one flask. Solo progress is separate.</p>'
    room(result||'Friend connected',`${summary}<p class="room-state" id="roomStatus" role="status">Both players must be ready.</p>`,[
      [result?'Rematch':'Ready',()=>{
        awaken();send({type:'ready'})
        $('#options button').disabled=true
        $('#roomStatus').textContent='Waiting for your friend…'
      }],['Leave',cleanup],
    ])
  }
  function message(data){
    lastReply=performance.now()
    if(data.type==='error') return fail(data.reason)
    if(data.type==='seat'){
      clearTimeout(timeout);seat=data.seat
      if(!seat) invite(data.id)
    }
    if(data.type==='lobby') lobby()
    if(data.type==='ready' && phase==='lobby' && data.ready[1-seat]) $('#roomStatus').textContent='Your friend is ready.'
    if(data.type==='countdown'){
      clearTimeout(finish)
      if(dialog.open) dialog.close()
      phase='countdown';score=data.score;lastInput=null
      game=new OnlineDuel(seat,onEvent)
      enter(game,`You ${score[seat]} : ${score[1-seat]} Friend`)
    }
    if(data.type==='state' && game){
      if(phase==='countdown'){
        phase='fight';fx('start')
      }
      game.receive(data)
    }
    if(data.type==='result'){
      phase='result';score=data.score
      game.result=data.winner<0?'draw':data.winner===seat?'victory':'defeat'
      clearInput();fx(game.result)
      const text={draw:'Draw',victory:'Victory',defeat:'Defeat'}[game.result]
      finish=setTimeout(()=>lobby(text),1100)
    }
  }
  function connect(id){
    phase='connecting'
    room('Duel a friend','<p>Connecting…</p>',[['Cancel',cleanup]])
    const ws=new WebSocket(endpoint+(id?`/join/${id}`:'/host'))
    socket=ws
    lastReply=performance.now()
    timeout=setTimeout(()=>fail('lost'),14000)
    heartbeat=setInterval(()=>{
      if(phase==='fight'&&performance.now()-lastReply>18000) return fail('lost')
      send({type:'ping'})
    },5000)
    ws.onmessage=e=>{if(socket===ws) message(JSON.parse(e.data))}
    ws.onclose=()=>{if(socket===ws) fail('lost')}
  }
  function input(action){
    if(phase!=='fight') return
    const x=inputValue(game.axis.x),y=inputValue(game.axis.y)
    const now=performance.now()
    if(!action&&lastInput && ((x===lastInput.x&&y===lastInput.y)||(now-lastInput.time<33&&(x||y)))) return
    lastInput={x,y,time:now}
    send({type:'input',x,y,action})
  }
  function leave(){
    if(phase==='fight'||phase==='countdown'){
      clearInput();input()
      room('Leave duel?','<p>The fight continues while this menu is open.</p>',[['Keep fighting',()=>dialog.close()],['Leave duel',cleanup]])
    }else cleanup()
  }
  function init(){
    $('#friends').disabled=false
    $('#friends').onclick=()=>connect()
    if(!location.hash.startsWith('#duel=')) return
    const id=location.hash.slice(6)
    if(!/^[a-f0-9-]{36}$/.test(id)) return fail('expired')
    phase='join'
    room('Duel invitation','<p>A friend has challenged you to a private duel. Your solo run is safe.</p>',[
      ['Join duel',()=>connect(id)],['Decline',cleanup],
    ])
  }
  return {init,input,leave,get phase(){return phase},get active(){return Boolean(phase)},
    disconnect:()=>{if(socket) cleanup()},
  }
}
