import {DurableObject} from 'cloudflare:workers'
import {Match,step} from '../src/versus.js'

export default {
  fetch(request,env){
    const origin=request.headers.get('Origin')
    const local=env.LOCAL==='yes'&&/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
    if(!local && origin!==env.ORIGIN) return new Response('Wrong origin',{status:403})
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket') return new Response('WebSocket required',{status:426})
    const path=new URL(request.url).pathname
    const [,role,room]=path.match(/^\/(join|resume)\/([a-f0-9-]{36})$/)||[]
    const id=path==='/host'?crypto.randomUUID():room
    if(!id) return new Response('Invalid invitation',{status:404})
    const headers=new Headers({Upgrade:'websocket','X-Duel-Role':role||'host'})
    return env.DUELS.getByName(id).fetch(`https://room/${id}`,{headers})
  }
}

const send=(socket,data)=>{
  if(socket?.readyState===1) socket.send(JSON.stringify(data))
}

const grace=15*60*1000

function reject(socket,reason){
  send(socket,{type:'error',reason})
  socket.close(1000,'Unavailable')
}

export class Arena extends DurableObject {
  constructor(ctx,env){
    super(ctx,env)
    this.seats=[null,null]
    this.keys=[]
    this.score=[0,0]
    this.ready=[false,false]
    this.phase='empty'
    this.lastSeen=[0,0]
    // No sockets need to remain open while both players are away.
    const saved=ctx.storage.kv.get('lobby')
    if(saved && saved.deadline>Date.now()){
      const {match,...room}=saved
      Object.assign(this,room)
      if(match) this.match=Match.restore(match)
    }
  }

  reserve(){
    const {keys,phase,deadline,score,ready}=this
    this.ctx.storage.kv.put('lobby',{keys,phase,deadline,score,ready,match:this.match?.checkpoint()})
    this.ctx.storage.setAlarm(deadline)
  }

  alarm(){
    if(this.phase==='empty'||Date.now()>=this.deadline) this.close('expired')
  }

  fetch(request){
    const [client,socket]=Object.values(new WebSocketPair())
    socket.accept()
    const id=new URL(request.url).pathname.slice(1)
    const role=request.headers.get('X-Duel-Role')
    if(this.deadline<=Date.now()) this.close('expired')
    if(role==='resume'){
      // The seat key travels in a single WebSocket message, never in a URL.
      const timer=setTimeout(()=>reject(socket,'expired'),5000)
      socket.addEventListener('message',event=>{
        clearTimeout(timer)
        const seat=this.keys.indexOf(event.data)
        if(seat===-1 || this.deadline<=Date.now()) return reject(socket,'expired')
        this.attach(socket,id,seat)
      },{once:true})
      socket.addEventListener('close',()=>clearTimeout(timer),{once:true})
    }else if(role==='host' && this.phase==='empty'){
      this.phase='waiting'
      this.deadline=Date.now()+grace
      this.keys.push(crypto.randomUUID())
      this.reserve()
      this.attach(socket,id,0)
    }else if(role==='join' && this.phase==='waiting'){
      this.phase='lobby'
      this.deadline=Date.now()+grace
      this.keys.push(crypto.randomUUID())
      this.reserve()
      this.attach(socket,id,1)
    }else{
      reject(socket,['empty','closed'].includes(this.phase)?'expired':'full')
    }
    return new Response(null,{status:101,webSocket:client})
  }

  attach(socket,id,seat){
    const previous=this.seats[seat]
    this.seats[seat]=socket
    if(previous?.readyState===1) reject(previous,'replaced')
    this.lastSeen[seat]=Date.now()
    this.expiry??=setInterval(()=>{
      const now=Date.now()
      if(now>this.deadline) this.close('expired')
      else if(this.phase==='fight'){
        for(const [i,s] of this.seats.entries()){
          if(s&&now-this.lastSeen[i]>25000) this.detach(s,i)
        }
      }
    },5000)
    let windowStart=Date.now(),messages=0
    socket.addEventListener('message',event=>{
      if(this.seats[seat]!==socket) return
      const now=Date.now()
      if(now-windowStart>=1000){windowStart=now;messages=0}
      if(++messages>100||typeof event.data!=='string'||event.data.length>180) return this.close('invalid')
      this.lastSeen[seat]=now
      let data
      try{data=JSON.parse(event.data)}catch{return}
      if(data?.type==='ping') return send(socket,{type:'pong'})
      if(data?.type==='away') return this.detach(socket,seat)
      if(data?.type==='leave') return this.close('left')
      if(data?.type==='ready' && (this.phase==='lobby'||this.phase==='result')){
        this.ready[seat]=true
        if(this.ready.every(Boolean)&&this.seats.every(Boolean)) this.countdown()
        else {
          this.reserve()
          this.broadcast({type:'ready',ready:this.ready})
        }
      }
      if(data?.type==='input'&&this.phase==='fight') this.match.input(seat,data.x,data.y,data.action)
    })
    for(const type of ['close','error']) socket.addEventListener(type,()=>this.detach(socket,seat))
    send(socket,{type:'seat',seat,id,key:this.keys[seat],phase:this.phase,deadline:this.deadline})
    if(this.phase==='lobby'||this.phase==='result'){
      this.broadcast({type:'lobby',ready:this.ready,connected:this.seats.map(Boolean),score:this.score,winner:this.match?.winner,deadline:this.deadline})
    }else if(this.phase==='fight'||this.phase==='countdown'){
      clearTimeout(this.startTimer);clearInterval(this.timer)
      this.countdown(true)
    }else if(this.phase==='interrupted'){
      if(this.seats.every(Boolean)) this.countdown(true)
      else send(socket,{type:'interrupted'})
    }
  }

  detach(socket,seat){
    if(this.seats[seat]!==socket) return
    this.seats[seat]=null
    if(socket.readyState===1) socket.close(1000,'Seat reserved')
    this.ready[seat]=false
    this.deadline=Date.now()+grace
    if(this.phase==='countdown'||this.phase==='fight'){
      clearTimeout(this.startTimer);clearInterval(this.timer)
      this.phase='interrupted'
    }
    this.reserve()
    this.broadcast({type:this.phase==='interrupted'?'interrupted':'away',deadline:this.deadline})
    if(!this.seats.some(Boolean)){
      clearInterval(this.expiry);this.expiry=null
    }
  }

  broadcast(message){
    for(const socket of this.seats) send(socket,message)
  }

  countdown(resume=false){
    this.phase='countdown'
    this.ctx.storage.kv.delete('lobby')
    this.ctx.storage.deleteAlarm()
    if(!resume) this.match=new Match()
    else for(const side of this.match.sides){
      side.axis.x=side.axis.y=0
      side.buffer=null
    }
    this.deadline=Date.now()+3000+grace
    this.lastSeen=[Date.now(),Date.now()]
    this.ready=[false,false]
    this.broadcast({type:'countdown',score:this.score,state:this.match.snapshot()})
    this.startTimer=setTimeout(()=>{
      this.phase='fight'
      const start=Date.now()-this.match.ticks*step*1000
      this.broadcast(this.match.snapshot())
      this.timer=setInterval(()=>{
        const match=this.match
        const until=Math.min(match.ticks+24,Math.floor((Date.now()-start)/(step*1000)))
        while(match.ticks<until && match.winner===null) match.update()
        this.broadcast(match.snapshot())
        if(match.winner!==null){
          clearInterval(this.timer)
          this.phase='result'
          this.deadline=Date.now()+grace
          if(match.winner>=0) this.score[match.winner]++
          this.reserve()
          this.broadcast({type:'result',winner:match.winner,score:this.score,deadline:this.deadline})
        }
      },1000/30)
    },3000)
  }

  close(reason){
    if(this.phase==='closed') return
    this.phase='closed'
    this.keys=[]
    this.ctx.storage.kv.delete('lobby')
    this.ctx.storage.deleteAlarm()
    clearInterval(this.expiry);clearTimeout(this.startTimer);clearInterval(this.timer)
    for(const socket of this.seats){
      if(socket?.readyState!==1) continue
      send(socket,{type:'error',reason})
      socket.close(1000,'Match ended')
    }
    this.seats=[]
  }
}
