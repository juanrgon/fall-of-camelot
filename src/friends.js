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
  replaced:'This duel is open in another tab.',
}
const reservationKey='camelot-duel-seat'
const grace=15*60*1000
const roomId=/^[a-f0-9-]{36}$/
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
  let socket,seat,phase,game,heartbeat,timeout,finish,lastInput,lastReply,retry
  let reservation,attempt=0,suspended=false
  let score=[0,0]
  function remember(value){
    reservation=value
    try{
      if(value) sessionStorage.setItem(reservationKey,JSON.stringify(value))
      else sessionStorage.removeItem(reservationKey)
    }catch{ /* In-memory recovery still works while the tab is open. */ }
  }
  function send(data){
    if(socket?.readyState===WebSocket.OPEN) socket.send(JSON.stringify(data))
  }
  function release(){
    clearInterval(heartbeat);clearTimeout(timeout);clearTimeout(retry);clearTimeout(finish)
    const old=socket
    socket=null
    old?.close()
  }
  function cleanup(){
    send({type:'leave'})
    release();remember(null);phase=null;game=null;attempt=0
    if(dialog.open) dialog.close()
    if(location.hash.startsWith('#duel=')||location.pathname==='/duel/') history.replaceState(null,'','/')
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
    const url=new URL('/duel/',location.origin);url.hash=`duel=${id}`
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
      try{await navigator.share({title:'Fight me in Fall of Camelot',url:url.href})}catch{ /* Share sheet dismissed. */ }
    }])
    controls.push(['Cancel',cleanup])
    room('Duel a friend',`<p>Send this link to one friend. Switch apps to share it, then return to this tab within 15 minutes.</p>
      <input id="invite" class="invite" aria-label="Invitation link" readonly>
      <p class="room-state" id="roomStatus" role="status">Waiting for your friend…</p>`,controls)
    $('#invite').value=url.href
    $('#invite').onclick=e=>e.target.select()
  }
  function lobby(result,ready=[false,false],away=false){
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
    $('#options button').disabled=ready[seat]
    if(away) $('#roomStatus').textContent='Waiting for your friend to return…'
    else if(ready[seat]) $('#roomStatus').textContent='Waiting for your friend…'
    else if(ready[1-seat]) $('#roomStatus').textContent='Your friend is ready.'
  }
  const outcome=winner=>winner<0?'Draw':winner===seat?'Victory':'Defeat'
  function message(data){
    lastReply=performance.now()
    if(data.type==='error') return fail(data.reason)
    if(data.type==='seat'){
      clearTimeout(timeout);seat=data.seat;attempt=0
      remember({id:data.id,key:data.key,deadline:Date.now()+grace})
      if(data.phase==='waiting') invite(data.id)
    }
    if(data.type==='lobby'){
      clearTimeout(finish)
      score=data.score
      lobby(data.winner==null?'':outcome(data.winner),data.ready,!data.connected[1-seat])
    }
    if(data.type==='away'||data.type==='interrupted') remember({...reservation,deadline:Date.now()+grace})
    if(data.type==='away'&&phase==='lobby') $('#roomStatus').textContent='Waiting for your friend to return…'
    if(data.type==='interrupted'){
      phase='interrupted'
      clearInput()
      room('Duel paused','<p>Your friend can return within 15 minutes. The fight will resume when you’re both back.</p>',[['Leave',cleanup]])
    }
    if(data.type==='ready' && phase==='lobby' && data.ready[1-seat]) $('#roomStatus').textContent='Your friend is ready.'
    if(data.type==='countdown'){
      clearTimeout(finish)
      if(dialog.open) dialog.close()
      phase='countdown';score=data.score;lastInput=null
      remember({...reservation,deadline:Date.now()+grace+3000})
      game=new OnlineDuel(seat,onEvent)
      if(data.state) game.receive(data.state)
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
      remember({...reservation,deadline:Date.now()+grace})
      game.result=data.winner<0?'draw':data.winner===seat?'victory':'defeat'
      clearInput();fx(game.result)
      finish=setTimeout(()=>lobby(outcome(data.winner)),1100)
    }
  }
  function retryConnection(){
    release()
    if(!reservation) return fail('lost')
    phase='reconnecting'
    if(document.hidden||suspended) return
    if(attempt>=5){
      room('Connection lost','<p>Return to your duel when you’re back online.</p>',[
        ['Reconnect',()=>{attempt=0;resume()}],['Leave',cleanup],
      ])
      return
    }
    retry=setTimeout(resume,Math.min(4000,300*2**attempt++))
  }
  function resume(){
    if(!reservation||suspended||document.hidden) return
    if(socket?.readyState===WebSocket.OPEN){
      send({type:'ping'})
      return
    }
    if(socket?.readyState===WebSocket.CONNECTING) return
    release()
    connect(reservation.id,true)
  }
  function suspend(){
    if(suspended) return
    suspended=true
    if(!reservation) return
    clearInput()
    remember({...reservation,deadline:Date.now()+grace})
    send({type:'away'})
    release()
    phase='reconnecting'
  }
  function returnToGame(){
    suspended=false
    resume()
  }
  function connect(id,restoring=false){
    phase='connecting'
    room('Duel a friend',restoring?'<p>Reconnecting…</p>':'<p>Connecting…</p>',[['Cancel',cleanup]])
    const path=restoring?`/resume/${id}`:id?`/join/${id}`:'/host'
    const ws=new WebSocket(endpoint+path)
    socket=ws
    if(restoring) ws.onopen=()=>{if(socket===ws) ws.send(reservation.key)}
    lastReply=performance.now()
    timeout=setTimeout(retryConnection,10000)
    heartbeat=setInterval(()=>{
      if(document.hidden) return
      if(performance.now()-lastReply>18000) return retryConnection()
      send({type:'ping'})
    },5000)
    ws.onmessage=e=>{if(socket===ws) message(JSON.parse(e.data))}
    ws.onclose=()=>{if(socket===ws) retryConnection()}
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
  function openInvite(){
    if(!location.hash.startsWith('#duel=')||phase) return
    const id=location.hash.slice(6)
    if(!roomId.test(id)) return fail('expired')
    phase='join'
    room('Duel invitation','<p>A friend has challenged you to a private duel. Your solo run is safe.</p>',[
      ['Join duel',()=>connect(id)],['Decline',cleanup],
    ])
  }
  function init(){
    $('#friends').disabled=false
    $('#friends').onclick=()=>connect()
    // A tab can enter the back/forward cache or be discarded by mobile Safari.
    // Only Cancel and Leave intentionally give up this seat.
    window.addEventListener('pagehide',suspend)
    window.addEventListener('pageshow',returnToGame)
    window.addEventListener('online',resume)
    window.addEventListener('hashchange',openInvite)
    document.addEventListener('visibilitychange',()=>document.hidden?suspend():returnToGame())
    try{
      const saved=JSON.parse(sessionStorage.getItem(reservationKey))
      if(saved?.deadline>Date.now()&&roomId.test(saved.id)&&roomId.test(saved.key)&&
        (!location.hash||location.hash===`#duel=${saved.id}`)){
        reservation=saved
        return resume()
      }
    }catch{ /* No tab storage. */ }
    openInvite()
  }
  return {init,input,leave,get phase(){return phase},get active(){return Boolean(phase)}}
}
